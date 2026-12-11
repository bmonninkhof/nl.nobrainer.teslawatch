// Gedeelde instellingen voor background.js en popup.html
// ntfy-topic: bij de eerste start maakt de extensie een eigen, willekeurig topic aan
// (aan te passen in de popup). Iedereen die je topic kent kan je meldingen lezen, dus geen vaste standaard.
const geldigTopic = t => typeof t === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(t);
function nieuwTopic() {
  const tekens = 'abcdefghijkmnpqrstuvwxyz23456789', r = new Uint8Array(16);
  crypto.getRandomValues(r);
  return 'teslawatch-' + [...r].map(b => tekens[b % tekens.length]).join('');
}
// Geeft het topic uit de instellingen; is er nog geen (geldig) topic, dan wordt er één gemaakt en bewaard.
async function zorgVoorTopic() {
  const { instellingen: i } = await chrome.storage.sync.get('instellingen');
  if (geldigTopic(i?.topic)) return i.topic;
  const topic = nieuwTopic();
  await chrome.storage.sync.set({ instellingen: { ...(i || {}), topic } });
  return topic;
}

// Zoekfrequentie in minuten (keuzes in de popup)
const INTERVALLEN = [1, 2, 5, 10, 15, 30, 60];   // oude vaste keuzes (≤ v4.8)
const INTERVAL_MIN = 1, INTERVAL_MAX = 240;

// Grenzen waartussen het volgende moment willekeurig gekozen wordt, in minuten.
// Instellingen van vóór v4.9 hadden één waarde (intervalMin) met ±20% speling.
function intervalGrenzen(inst) {
  let van = Number(inst.intervalVan), tot = Number(inst.intervalTot);
  if (!(van >= INTERVAL_MIN) || !(tot >= van)) {
    const oud = Number(inst.intervalMin) || 5;
    van = Math.max(INTERVAL_MIN, Math.round(oud * 0.8)); tot = Math.max(van, Math.round(oud * 1.2));
  }
  return [Math.min(van, INTERVAL_MAX), Math.min(tot, INTERVAL_MAX)];
}

// Veiligheid na een blokkade door Tesla: VOORZICHTIG_UUR uur lang minimaal
// inst.veiligMin minuten tussen de checks (0 = uit), met 25% willekeurige speling.
const VOORZICHTIG_UUR = 24, STANDAARD_VEILIG = 20;
const veiligMinVan = inst => { const v = Number(inst.veiligMin ?? STANDAARD_VEILIG); return v >= 0 && v <= INTERVAL_MAX ? Math.round(v) : STANDAARD_VEILIG; };
function zoekGrenzen(inst, voorzichtig) {
  const [van, tot] = intervalGrenzen(inst), veilig = veiligMinVan(inst);
  if (!voorzichtig || !veilig || van >= veilig) return [van, tot];
  return [veilig, Math.max(tot, Math.round(veilig * 1.25))];
}

// Kleuren: label + namen/codes die Tesla's voorraad-API ervoor kan teruggeven.
// De naam (bv. "Marine Blue") is leidend: codes als BLUE, RED en BLACK worden
// bij occasions ook voor oudere kleuren gebruikt en zijn dus niet eenduidig.
const KLEUREN = [
  { id: 'stealth_grey',    label: 'Stealth Grey',    codes: ['GREY', 'STGR', 'STEALTH_GREY', 'PN01'] },
  { id: 'midnight_silver', label: 'Midnight Silver', codes: ['MSM', 'MIDNIGHT_SILVER', 'PMNG'] },
  { id: 'marine_blue',     label: 'Marine Blue',     codes: ['BLUE', 'MARINE_BLUE'] },
  { id: 'glacier_blue',    label: 'Glacier Blue',    codes: ['GLACIER_BLUE'] },
  { id: 'quicksilver',     label: 'Quicksilver',     codes: ['QUICKSILVER', 'SILVER', 'PN00'] },
  { id: 'pearl_white',     label: 'Pearl White',     codes: ['WHITE', 'PEARL_WHITE', 'PPSW'] },
  { id: 'diamond_black',   label: 'Diamond Black',   codes: ['DIAMOND_BLACK', 'PX02'] },
  { id: 'ultra_red',       label: 'Ultra Red',       codes: ['ULTRA_RED', 'PR01'] },
  // Oudere kleuren, komen alleen nog bij occasions voor
  { id: 'solid_black',     label: 'Solid Black',     codes: ['BLACK', 'PBSB'] },
  { id: 'deep_blue',       label: 'Deep Blue',       codes: ['PPSB'] },
  { id: 'red_multicoat',   label: 'Red Multi-Coat',  codes: ['RED', 'PPMR'] },
  { id: 'cherry_red',      label: 'Midnight Cherry', codes: ['CHERRY', 'PR00'] },
  { id: 'overig',          label: 'Overige kleur', codes: [] }
];

const UITVOERINGEN = [
  { id: 'LRAWD', label: 'Long Range AWD' },
  { id: 'PAWD',  label: 'Performance AWD' },
  { id: 'LRRWD', label: 'Long Range RWD' },
  { id: 'RWD',   label: 'RWD (standaard)' },
  { id: 'overig', label: 'Overige uitvoering' }
];

const INTERIEURS = [
  { id: 'zwart',  label: 'Zwart',  codes: ['PREMIUM_BLACK', 'BLACK'] },
  { id: 'wit',    label: 'Wit',    codes: ['PREMIUM_WHITE', 'WHITE'] },
  { id: 'overig', label: 'Overig', codes: [] }
];

const VELGEN = [
  { id: '19', label: '19"', codes: ['NINETEEN'] },
  { id: '20', label: '20"', codes: ['TWENTY'] },
  { id: '21', label: '21"', codes: ['TWENTY_ONE'] },
  { id: 'overig', label: 'Overig', codes: [] }
];

// "Voorwaarde" zoals Tesla die op de advertentie van een occasion toont
const VOORWAARDEN = [
  { id: 'schoon',      label: 'Geen schade' },           // alleen "Tesla certified occasion"
  { id: 'herstel',     label: 'Schadeherstel in verleden' },
  { id: 'gerepareerd', label: 'Eerder gerepareerd' }
];

// Standaard = de instellingen van v2.x; occasions staan uit tot je ze aanvinkt
const STANDAARD = {
  zoekNieuw: true,
  zoekOccasion: false,
  kleuren: ['stealth_grey', 'midnight_silver', 'marine_blue'],
  uitvoeringen: ['LRAWD', 'PAWD'],
  interieur: ['zwart', 'wit', 'overig'],
  minJaar: 2026,          // nieuw: bouwjaar vanaf
  occJaarVan: 2020,       // occasions: bouwjaar van … t/m …
  occJaarTot: 2035,
  occMaxKm: 0,            // occasions: maximale km-stand (0 = geen limiet)
  velgen: ['19', '20', '21', 'overig'],
  trekhaak: false,        // true = alleen auto's met trekhaak
  schadevrij: false,      // vervangen door voorwaarden (zie gekozenVoorwaarden)
  prijsdaling: true,      // ook melden als een treffer goedkoper wordt
  bijnaTreffers: true,
  wegMelden: true,        // push als een gemelde auto van de site verdwijnt    // ook melden als alleen trekhaak of (iets te hoge) km-stand ontbreekt
  aanbodMelden: false,    // push bij elke wijziging in het aanbod (ook buiten je filters)
  dagOverzicht: false,    // één push per dag met wat er bij kwam en verdween
  dagOverzichtUur: 20,    // vanaf dit uur
  stilNacht: true,
  topic: '',             // wordt bij de eerste start gemaakt (zorgVoorTopic)
  intervalMin: 5,
  veiligMin: STANDAARD_VEILIG   // na een blokkade 24 uur lang minimaal zoveel minuten
};

const optieNaam = (c, groep) => ((c.OptionCodeData || []).find(o => o.group === groep) || {}).name || '';
const codes = v => (Array.isArray(v) ? v : []).map(x => String(x).toUpperCase());

// Bepaal de kleur van een auto (of 'overig' als die onbekend is)
function kleurVan(c) {
  const paint = codes(c.PAINT);
  const naam = optieNaam(c, 'PAINT');
  const bekende = KLEUREN.filter(k => k.id !== 'overig');
  const k = naam
    ? bekende.find(k => naam.toLowerCase().includes(k.label.toLowerCase()))
    : bekende.find(k => paint.some(p => k.codes.includes(p)));
  return k || { id: 'overig', label: naam || paint.join('+') || 'onbekende kleur' };
}

// Tesla gebruikt per modeljaar andere codes (LRAWD/PRAWD, LRRWD/PRRWD), en PRRWD
// staat zowel voor standaard RWD als Long Range RWD: daarom eerst op naam.
function uitvoeringVan(c) {
  const t = codes(c.TRIM);
  const naam = String(c.TrimName || '').toLowerCase();
  const vind = id => UITVOERINGEN.find(u => u.id === id);
  if (t.includes('PAWD') || naam.includes('performance')) return vind('PAWD');
  const awd = /all-wheel|vierwiel|awd|dual motor/.test(naam);
  const rwd = /achterwiel|rear-wheel|rwd/.test(naam);
  if (naam.includes('long range') && awd) return vind('LRAWD');
  if (naam.includes('long range') && rwd) return vind('LRRWD');
  if (rwd) return vind('RWD');
  if (!naam) {
    if (t.includes('LRAWD') || t.includes('PRAWD')) return vind('LRAWD');
    if (t.includes('LRRWD')) return vind('LRRWD');
    if (t.includes('RWD')) return vind('RWD');
  }
  return { id: 'overig', label: c.TrimName || t.join('+') || 'onbekend' };
}

function interieurVan(c) {
  const int = codes(c.INTERIOR);
  const naam = optieNaam(c, 'INTERIOR');
  const opCode = INTERIEURS.find(i => int.some(x => i.codes.includes(x)));
  if (opCode) return opCode;
  const n = naam.toLowerCase();
  if (/wit|white/.test(n)) return INTERIEURS[1];   // eerst wit: "Zwart en wit" is het witte interieur
  if (/zwart|black/.test(n)) return INTERIEURS[0];
  return { id: 'overig', label: naam || int.join('+') || 'onbekend' };
}

function velgVan(c) {
  const w = codes(c.WHEELS);
  const opCode = VELGEN.find(v => w.some(x => v.codes.includes(x)));
  if (opCode) return opCode;
  const naam = optieNaam(c, 'WHEELS');
  const maat = (naam.match(/\b(19|20|21)\b/) || [])[1];
  return VELGEN.find(v => v.id === maat) || { id: 'overig', label: naam || w.join('+') || 'onbekend' };
}

const heeftTrekhaak = c => codes(c.ADL_OPTS).includes('TOWING') || (c.OptionCodeData || []).some(o => o.group === 'TOWING');

// Tesla meldt eerdere schade in VehicleHistory ("PREVIOUS ACCIDENT(S)") of DamageDisclosure
const heeftSchade = c => /ACCIDENT|DAMAGE/i.test(String(c.VehicleHistory || '')) || c.DamageDisclosure === true;

// Zo vertaalt Tesla dit naar "Voorwaarde" op de advertentie (nagekeken op tesla.com, 14-10-2026):
// schademelding (DamageDisclosure / DMGDSC) → "Eerder gerepareerd",
// alleen eerdere schade in de historie → "Schadeherstel in verleden".
function voorwaardeVan(c) {
  const id = c.DamageDisclosure === true || codes(c.TitleSubtype).includes('DMGDSC') ? 'gerepareerd'
    : /ACCIDENT|DAMAGE/i.test(String(c.VehicleHistory || '')) ? 'herstel' : 'schoon';
  return VOORWAARDEN.find(v => v.id === id);
}

// Gekozen voorwaarden; instellingen van vóór v4.4 hadden alleen het vinkje "schadevrij"
const gekozenVoorwaarden = inst => Array.isArray(inst.voorwaarden) ? inst.voorwaarden
  : inst.schadevrij ? ['schoon'] : VOORWAARDEN.map(v => v.id);

// Waarom valt een auto (soort: 'new' of 'used') buiten de instellingen? Leeg = treffer.
function redenen(c, soort, inst) {
  const r = [], jaar = Number(c.Year), occ = soort === 'used';
  if (occ ? (jaar < Number(inst.occJaarVan || 0) || jaar > Number(inst.occJaarTot || 9999)) : jaar < Number(inst.minJaar || 0)) r.push('bouwjaar');
  if (!inst.uitvoeringen.includes(uitvoeringVan(c).id)) r.push('uitvoering');
  if (!inst.kleuren.includes(kleurVan(c).id)) r.push('kleur');
  if (!inst.interieur.includes(interieurVan(c).id)) r.push('interieur');
  if (!inst.velgen.includes(velgVan(c).id)) r.push('velgen');
  if (occ && Number(inst.occMaxKm) > 0 && Number(c.Odometer) > Number(inst.occMaxKm)) r.push('km-stand');
  if (inst.trekhaak && !heeftTrekhaak(c)) r.push('geen trekhaak');
  if (occ && !gekozenVoorwaarden(inst).includes(voorwaardeVan(c).id)) r.push('voorwaarde');
  return r;
}
const pastBij = (c, soort, inst) => redenen(c, soort, inst).length === 0;

// Bijna-treffer: de auto valt alléén af op zachte eisen, namelijk geen trekhaak
// en/of een km-stand tot 15% boven de limiet. Alle andere eisen blijven hard.
const BIJNA_KM_MARGE = 0.15;
function bijnaRedenen(c, soort, inst, r = redenen(c, soort, inst)) {
  if (!inst.bijnaTreffers || !r.length) return null;
  const kmZacht = Number(c.Odometer) <= Number(inst.occMaxKm) * (1 + BIJNA_KM_MARGE);
  const zacht = r.every(x => x === 'geen trekhaak' || (x === 'km-stand' && kmZacht));
  if (!zacht) return null;
  return r.map(x => x === 'km-stand' ? `${Number(c.Odometer).toLocaleString('nl-NL')} km` : x);
}

// Waaraan we een auto herkennen: het VIN, of als dat ontbreekt de combinatie
// van soort, uitvoering, kleur, bouwjaar en km-stand.
const sleutelVan = (c, soort) => c.VIN || ['geen-vin', soort, uitvoeringVan(c).id, kleurVan(c).id, c.Year, c.Odometer].join('|');

const linkVan = (c, soort) => c.VIN ? `https://www.tesla.com/nl_NL/my/order/${c.VIN}${soort === 'used' ? '?titleStatus=used&redirect=no' : ''}` : `https://www.tesla.com/nl_NL/inventory/${soort}/my`;

// Lakkleuren voor de bolletjes op de overzichts- en geschiedenispagina
const LAK = { 'Stealth Grey': '#4b4f55', 'Midnight Silver': '#5d6166', 'Marine Blue': '#1e3a5c', 'Glacier Blue': '#9bbad3', 'Quicksilver': '#b8bcc0', 'Pearl White': '#f3f3f0',
  'Diamond Black': '#0b0c0e', 'Solid Black': '#141414', 'Ultra Red': '#a4121c', 'Deep Blue': '#1c3b70', 'Red Multi-Coat': '#a8161e', 'Midnight Cherry': '#5b1522', 'Coastal Blue': '#3d6f91' };

// Icoon "openen op tesla.com" (overzicht en geschiedenis)
const ICOON_LINK = '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M9 2h5v5M14 2 7.5 8.5M12 9.5V13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Nieuwe auto's zijn bij Tesla NL vaak "demo" (meestal 4–9 km). Vanaf 50 km is het echt
// een demovoertuig en tonen we de km-stand ook bij nieuwe auto's.
const DEMO_KM = 50;
const toonKm = (soort, km) => km != null && km !== '' && (soort === 'used' || Number(km) >= DEMO_KM);
const isDemo = (soort, km) => soort !== 'used' && Number(km) >= DEMO_KM;

// Pushmeldingen gepauzeerd? (chrome.storage.local 'pushPauze' = { tot: tijdstip } of { tot: 0 } = tot je ze weer aanzet)
const pushGepauzeerd = (p, nu = Date.now()) => !!p && (!p.tot || nu < p.tot);
const pauzeTekst = p => !p?.tot ? 'uit tot je ze weer aanzet'
  : `gepauzeerd tot ${new Date(p.tot).toLocaleString('nl-NL', { ...(new Date(p.tot).toDateString() === new Date().toDateString() ? {} : { weekday: 'short' }), hour: '2-digit', minute: '2-digit' })}`;
