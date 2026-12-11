// "★ voorkeur" op de geschiedenispagina moet precies gelijk zijn aan een treffer (redenen leeg),
// voor elke combinatie van instellingen en auto-eigenschappen (v5.12)
const fs = require('fs'), path = require('path'), vm = require('vm');
const { maak, eis, klaar } = require('./nep-chrome');
const E = path.join(__dirname, '..', 'extensie') + '/';

let zaad = 7; const rnd = () => (zaad = (zaad * 16807) % 2147483647) / 2147483647;
const kies = l => l[Math.floor(rnd() * l.length)];
const deel = l => { const r = l.filter(() => rnd() < 0.5); return r.length ? r : [kies(l)]; };

const TRIMS = [['PAWD', 'Performance All-Wheel Drive'], ['PRAWD', 'Premium Long Range All-Wheel Drive'], ['LRAWD', 'Long Range All-Wheel Drive'],
  ['PRRWD', 'Premium Long Range achterwielaandrijving'], ['LRRWD', 'Long Range achterwielaandrijving'], ['MYRWD', 'Achterwielaandrijving']];
const LAKKEN = [['Stealth Grey', 'PN01'], ['Quicksilver', 'PN00'], ['Pearl White', 'PPSW'], ['Diamond Black', 'PX02'], ['Marine Blue', 'MARINE_BLUE'],
  ['Glacier Blue', 'GLACIER_BLUE'], ['Ultra Red', 'PR01'], ['Solid Black', 'PBSB'], ['Coastal Blue', 'COASTAL']];
const INT = [['PREMIUM_BLACK', 'Volledig zwart premium interieur'], ['PREMIUM_WHITE', 'Zwart en wit premium interieur'], ['CREAM', 'Crème interieur']];
const WIEL = [['NINETEEN', '19" Gemini'], ['TWENTY', '20" Helix'], ['TWENTY_ONE', '21" Überturbine'], ['EIGHTEEN', "18'' Aperture-velgen"]];
const HIST = [['CLEAN', false], ['PREVIOUS_ACCIDENT', false], ['CLEAN', true]];

const ctx = { console }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(E + 'config.js', 'utf8'), ctx);
const G = fs.readFileSync(E + 'geschiedenis.js', 'utf8');
vm.runInContext('var inst; const getal = n => Number(n).toLocaleString("nl-NL");' + G.slice(G.indexOf('function nietVoorkeur'), G.indexOf('function filterFuncties')) + ';this.nv = nietVoorkeur;', ctx);

(async () => {
  let getest = 0, fout = 0, sterren = 0; const voorbeelden = [];
  for (let ronde = 0; ronde < 60; ronde++) {
    const inst = { ...vm.runInContext('STANDAARD', ctx), topic: 'test-topic', stilNacht: false, intervalVan: 5, intervalTot: 8,
      zoekNieuw: rnd() < 0.8, zoekOccasion: rnd() < 0.8,
      kleuren: deel(['stealth_grey', 'midnight_silver', 'marine_blue', 'glacier_blue', 'quicksilver', 'pearl_white', 'diamond_black', 'ultra_red', 'solid_black', 'red_multicoat', 'overig']),
      uitvoeringen: deel(['RWD', 'LRRWD', 'LRAWD', 'PAWD']), interieur: deel(['zwart', 'wit', 'overig']), velgen: deel(['19', '20', '21', 'overig']),
      minJaar: kies([2024, 2026, 2027]), occJaarVan: kies([2020, 2023, 2026]), occJaarTot: kies([2024, 2035]), occMaxKm: kies([0, 25000, 60000]),
      trekhaak: rnd() < 0.3, voorwaarden: deel(['schoon', 'herstel', 'gerepareerd']) };
    if (!inst.zoekNieuw && !inst.zoekOccasion) inst.zoekNieuw = true;
    const autos = { new: [], used: [] };
    for (let n = 0; n < 40; n++) {
      const occ = rnd() < 0.5, [tc, tn] = kies(TRIMS), [lk, lc] = kies(LAKKEN), [ic, inn] = kies(INT), [wc, wn] = kies(WIEL), [vh, schade] = kies(HIST), haak = rnd() < 0.5;
      autos[occ ? 'used' : 'new'].push({ VIN: `XP7Y${ronde}X${n}${occ ? 'U' : 'N'}`, Year: kies([2021, 2023, 2024, 2025, 2026, 2027]), TotalPrice: 50000, PAINT: [lc], TRIM: [tc], TrimName: tn,
        INTERIOR: [ic], WHEELS: [wc], ADL_OPTS: haak ? ['TOWING'] : null, VehicleHistory: occ ? vh : 'CLEAN', DamageDisclosure: occ && schade, Odometer: occ ? kies([12000, 24000, 27000, 45000, 90000]) : kies([0, 5, 6000]),
        OdometerType: 'Km', MetroName: 'Tilburg', OptionCodeData: [{ group: 'PAINT', name: lk }, { group: 'INTERIOR', name: inn }, { group: 'WHEELS', name: wn }, ...(haak ? [{ group: 'TOWING', name: 'Trekhaak' }] : [])] });
    }
    const t = maak(inst, autos);
    await t.check(false);
    ctx.inst = { ...inst };
    for (const c of t.local.voorraad) {
      const h = t.local.geschiedenis[c.sleutel], ster = !ctx.nv(h).length, treffer = !c.redenen.length;
      getest++; if (ster) sterren++;
      if (ster !== treffer) { fout++; if (voorbeelden.length < 5) voorbeelden.push(`${h.uitvoering} ${h.kleur} ${h.interieur} ${h.velgen} ${h.jaar} ${h.km}km: ster=${ster}, treffer=${treffer} (${c.redenen.join(',')} / ${ctx.nv(h).join(',')})`); }
    }
  }
  eis(`★ voorkeur gelijk aan treffer bij ${getest} auto's in 60 instellingen (${sterren} sterren)`, fout === 0, voorbeelden.join('\n'));
  klaar();
})();
