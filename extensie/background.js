importScripts('config.js');

const STORING_NA = 3;          // storingsmelding na 3 mislukte checks op rij
// Weigert Tesla de toegang (HTTP 403/429), dan pauzeren we: 30 min, daarna 1, 2 en max. 4 uur.
// Doorgaan met elke 5 minuten proberen verlengt zo'n blokkade alleen maar.
const PAUZE_MIN = [30, 60, 120, 240];
const isBlokkade = fout => /HTTP (403|429)/.test(fout || '');
const klokTijd = t => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const MAX_PAGINAS = 10;
// Push "verdwenen" als een gemelde auto 2 geslaagde checks op rij niet meer te zien is
// (1 check is te gevoelig: Tesla's paginering laat soms een auto een keer weg).
const WEG_MELDEN_NA = 2;        // Tesla geeft ±24 auto's per pagina

function duurTekst(ms) {
  const min = Math.max(1, Math.round(ms / 60e3));
  if (min < 60) return `${min} min`;
  const u = Math.round(min / 60);
  return u < 48 ? `${u} uur` : `${Math.floor(u / 24)} dagen ${u % 24} uur`;
}

// "Model Y Long Range All-Wheel Drive" → "Long Range AWD" (voor korte regels in een push)
const korteNaam = n => String(n || '?').replace(/^Model Y\s*/i, '').replace(/All-Wheel Drive/i, 'AWD').replace(/Rear-Wheel Drive/i, 'RWD').replace(/Achterwielaandrijving/i, 'RWD').replace(/Vierwielaandrijving/i, 'AWD');

async function instellingen() {
  const { instellingen: i } = await chrome.storage.sync.get('instellingen');
  const inst = { ...STANDAARD, ...(i || {}) };
  if (!geldigTopic(inst.topic)) inst.topic = await zorgVoorTopic();
  if (!INTERVALLEN.includes(Number(inst.intervalMin))) inst.intervalMin = STANDAARD.intervalMin;
  return inst;
}

// Haalt alle pagina's op voor 'new' of 'used'. Draait zowel in de service worker
// als (fallback) in een tesla.com-tab en moet dus op zichzelf staan.
async function haalVoorraad(soort, maxPaginas) {
  const alle = [], gezien = new Set();
  try {
    // Tesla sorteert op prijs; bij gelijke prijzen verspringen auto's soms tussen
    // pagina's. Ontbreekt er daardoor een, dan volgt een tweede ronde in omgekeerde volgorde.
    for (const order of ['asc', 'desc']) {
      let totaal = 0;
      for (let pagina = 0, offset = 0; pagina < maxPaginas; pagina++) {
        if (pagina || order === 'desc') await new Promise(r => setTimeout(r, 1500 + Math.random() * 2000));   // 1,5–3,5 s
        const q = { query: { model: 'my', condition: soort, options: {}, arrangeby: 'Price', order, market: 'NL', language: 'nl', super_region: 'europe', lng: 4.9, lat: 52.37, zip: '1000', range: 0 }, offset, count: 50, outsideOffset: 0, outsideSearch: false };
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25000);
        const r = await fetch('https://www.tesla.com/inventory/api/v4/inventory-results?query=' + encodeURIComponent(JSON.stringify(q)), { cache: 'no-store', credentials: 'include', signal: ctl.signal });
        if (!r.ok) { clearTimeout(t); return { fout: 'Tesla HTTP ' + r.status }; }
        const j = await r.json(); clearTimeout(t);
        const res = Array.isArray(j.results) ? j.results : [...(j.results?.exact || []), ...(j.results?.approximate || [])];
        totaal = Number(j.total_matches_found || 0);
        if (!res.length) break;
        offset += res.length;
        for (const c of res) {
          const k = c.VIN || [c.TrimName, c.PAINT, c.Year, c.Odometer, c.TotalPrice].join('|');
          if (gezien.has(k)) continue;
          gezien.add(k);
          // alleen de velden die we gebruiken (een volledige auto is ±15 kB)
          // TotalPrice is de adviesprijs vóór korting; de site toont InventoryPrice (na korting)
          alle.push({ VIN: c.VIN, Year: c.Year, TotalPrice: Number(c.InventoryPrice) || Number(c.Price) || c.TotalPrice, AdviesPrijs: c.TotalPrice, PAINT: c.PAINT, TRIM: c.TRIM, TrimName: c.TrimName, INTERIOR: c.INTERIOR, WHEELS: c.WHEELS, ADL_OPTS: c.ADL_OPTS, VehicleHistory: c.VehicleHistory, DamageDisclosure: c.DamageDisclosure, TitleSubtype: c.TitleSubtype, Odometer: c.Odometer, OdometerType: c.OdometerType, MetroName: c.MetroName, City: c.City,
            OptionCodeData: (c.OptionCodeData || []).filter(o => ['PAINT', 'INTERIOR', 'WHEELS', 'TOWING'].includes(o.group)).map(o => ({ group: o.group, name: o.name })) });
        }
        if (offset >= totaal) break;
      }
      if (alle.length >= totaal) break;
    }
    return { res: alle };
  } catch (e) { return { fout: String(e) }; }
}

// Een belofte die hoe dan ook binnen ms milliseconden afloopt
const metLimiet = (belofte, ms, wat) => Promise.race([belofte,
  new Promise((_, nee) => setTimeout(() => nee(new Error(`${wat}: geen antwoord binnen ${ms / 1000} s`)), ms))]);

async function scriptInTab(tabId, soort, ms = 75000) {
  const [{ result }] = await metLimiet(
    chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func: haalVoorraad, args: [soort, MAX_PAGINAS] }), ms, 'tabblad');
  return result || { fout: 'geen resultaat uit tabblad' };
}

function wachtTotGeladen(tabId, ms) {
  return new Promise(klaar => {
    const stop = () => { clearTimeout(t); chrome.tabs.onUpdated.removeListener(l); klaar(); };
    const l = (id, info) => { if (id === tabId && info.status === 'complete') stop(); };
    const t = setTimeout(stop, ms);
    chrome.tabs.onUpdated.addListener(l);
    chrome.tabs.get(tabId).then(tab => { if (tab.status === 'complete') stop(); }, stop);
  });
}

// Ophalen via een tesla.com-tabblad. Eerst een tabblad dat al open, geladen en niet
// geparkeerd is; lukt dat niet, dan een eigen achtergrondtabblad (bron.eigenTab),
// dat haalAlles na afloop weer sluit.
async function haalViaTab(soort, bron) {
  if (!bron.eigenTab) {
    const open = await chrome.tabs.query({ url: 'https://www.tesla.com/*', discarded: false, status: 'complete' });
    if (open[0]) {
      try { const r = await scriptInTab(open[0].id, soort, 40000); if (!r.fout) return r; } catch (e) {}
    }
    try {
      const tab = await chrome.tabs.create({ url: `https://www.tesla.com/nl_NL/inventory/${soort}/my`, active: false });
      bron.eigenTab = tab.id;
      await chrome.storage.session.set({ eigenTab: tab.id });
      await wachtTotGeladen(tab.id, 25000);
    } catch (e) { return { fout: 'kan geen tabblad openen (staat er een Chrome-venster open?): ' + e.message }; }
  }
  try { return await scriptInTab(bron.eigenTab, soort); }
  catch (e) { return { fout: e.message }; }
}

async function sluitEigenTab() {
  const { eigenTab } = await chrome.storage.session.get('eigenTab');
  if (eigenTab != null) { await chrome.tabs.remove(eigenTab).catch(() => {}); await chrome.storage.session.remove('eigenTab'); }
}

// Nieuw en/of occasions ophalen; elke auto krijgt zijn soort mee
async function haalAlles(inst) {
  const soorten = [inst.zoekNieuw && 'new', inst.zoekOccasion && 'used'].filter(Boolean);
  const res = [], bron = {}; let viaTab = false;
  try {
    for (const soort of soorten) {
      // als rechtstreeks ophalen al mislukte, de volgende soort meteen via het tabblad
      let data = viaTab ? { fout: 'overgeslagen' } : await haalVoorraad(soort, MAX_PAGINAS);
      if (data.fout) {
        const tab = await haalViaTab(soort, bron);
        if (tab.fout) return { fout: `${soort === 'used' ? 'occasions' : 'nieuw'}: ${data.fout} / ${tab.fout}` };
        data = tab; viaTab = true;
      }
      for (const c of data.res) res.push({ ...c, soort });
    }
    return { res, viaTab };
  } finally { await sluitEigenTab(); }
}

// altijd: ook versturen als de meldingen gepauzeerd zijn (testmelding)
async function ntfy(body, { altijd = false } = {}) {
  const { pushPauze } = await chrome.storage.local.get('pushPauze');
  if (!altijd && pushGepauzeerd(pushPauze)) {
    // niet versturen, wel in het logboek, en voor de rest gewoon als "gemeld" behandelen:
    // zo krijg je na de pauze niet alsnog een stapel meldingen over auto's van tijdens de pauze
    await logMelding({ id: '', t: Date.now(), titel: body.title, tekst: body.message, prio: body.priority, tags: body.tags, link: body.click || '', gepauzeerd: true });
    return;
  }
  const { topic } = await instellingen();
  const p = await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify({ topic, ...body }) });
  if (!p.ok) throw new Error('ntfy ' + p.status);
  let id = '';
  try { id = (await p.json()).id || ''; } catch (e) {}
  await logMelding({ id, t: Date.now(), titel: body.title, tekst: body.message, prio: body.priority, tags: body.tags, link: body.click || '' });
}

// Logboek van verstuurde pushes (voor meldingen.html). Na elkaar wegschrijven, zodat
// twee pushes vlak achter elkaar elkaar niet overschrijven.
const MELDINGEN_MAX = 1000;
let logRij = Promise.resolve();
function logMelding(m) {
  logRij = logRij.then(async () => {
    const { meldingen = [] } = await chrome.storage.local.get('meldingen');
    meldingen.push(m);
    await chrome.storage.local.set({ meldingen: meldingen.slice(-MELDINGEN_MAX) });
  }).catch(() => {});
  return logRij;
}

// Start een check, maar nooit twee tegelijk, en leg ook een onverwachte fout vast:
// een check mag niet geruisloos kunnen vastlopen.
async function check(force) {
  const tijd = () => new Date().toLocaleString('nl-NL');
  const { bezig } = await chrome.storage.session.get('bezig');
  if (bezig && Date.now() - bezig < 4 * 60e3) return { bezig: true, tijd: tijd() };
  await chrome.storage.session.set({ bezig: Date.now() });
  await sluitEigenTab();                                   // achtergebleven tabblad van een afgebroken check
  const wakker = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20000);   // houdt de service worker in leven
  try {
    return await metLimiet(voerCheckUit(force), 3.5 * 60e3, 'check');
  } catch (e) {
    const out = { fout: 'check afgebroken: ' + (e?.message || e), tijd: tijd() };
    await chrome.storage.local.set({ laatste: out });
    chrome.action.setBadgeText({ text: '!' });
    chrome.action.setBadgeBackgroundColor({ color: '#b00020' });
    return out;
  } finally {
    clearInterval(wakker);
    await chrome.storage.session.remove('bezig');
  }
}

async function voerCheckUit(force) {
  const nu = new Date();
  const inst = await instellingen();
  if (!force && inst.stilNacht && nu.getHours() < 6) {
    const out = { stil: true, tijd: nu.toLocaleString('nl-NL') };
    await chrome.storage.local.set({ laatste: out });
    return out;
  }

  if (!inst.zoekNieuw && !inst.zoekOccasion) {
    const out = { leeg: true, tijd: nu.toLocaleString('nl-NL') };
    await chrome.storage.local.set({ laatste: out });
    chrome.action.setBadgeText({ text: '' });
    return out;
  }

  const { pauzeTot, pauzeReden } = await chrome.storage.local.get(['pauzeTot', 'pauzeReden']);
  if (!force && pauzeTot && Date.now() < pauzeTot) {
    const out = { gepauzeerd: true, tot: pauzeTot, reden: pauzeReden, tijd: nu.toLocaleString('nl-NL') };
    await chrome.storage.local.set({ laatste: out });
    return out;
  }

  let data;
  try { data = await metLimiet(haalAlles(inst), 3 * 60e3, 'ophalen'); }
  catch (e) { data = { fout: e?.message || String(e) }; }

  const st = await chrome.storage.local.get(['foutenOpRij', 'storingGemeld', 'gemeld', 'bekend', 'blokkadesOpRij', 'geschiedenis', 'prijsBron', 'aanbodLog', 'dagOverzichtT']);
  let foutenOpRij = st.foutenOpRij || 0;
  let out;

  if (data.fout) {
    foutenOpRij++;
    out = { fout: data.fout };
    const blokkade = isBlokkade(data.fout);
    if (blokkade) {
      const n = (st.blokkadesOpRij || 0) + 1;
      const tot = Date.now() + PAUZE_MIN[Math.min(n, PAUZE_MIN.length) - 1] * 60e3;
      // na de pauze nog een dag rustiger zoeken (blijft staan als checks weer lukken)
      const { voorzichtigTot: alVoorzichtig } = await chrome.storage.local.get('voorzichtigTot');
      await chrome.storage.local.set({ blokkadesOpRij: n, pauzeTot: tot, pauzeReden: data.fout, voorzichtigTot: Date.now() + VOORZICHTIG_UUR * 3600e3 });
      // push bij de eerste blokkade; tijdens de voorzichtige periode niet bij elke herhaling
      if (!(alVoorzichtig > Date.now())) {
        const veilig = veiligMinVan(inst);
        const daarna = veilig ? `Daarna zoekt hij ${VOORZICHTIG_UUR} uur lang hooguit om de ${veilig}–${Math.round(veilig * 1.25)} minuten.` : 'Daarna zoekt hij weer volgens je gewone instelling.';
        try { await ntfy({ title: 'Tesla-alarm: geblokkeerd door Tesla', message: `Tesla weigert de toegang (${data.fout}).\nDe extensie pauzeert tot ${klokTijd(tot)}. ${daarna}`, priority: 3, tags: ['no_entry'] }); } catch (e) {}
      }
      out.pauzeTot = tot;
    }
    if (foutenOpRij >= STORING_NA && !st.storingGemeld) {
      const uitleg = blokkade ? `\nTesla weigert de toegang (botbeveiliging). De extensie pauzeert tot ${klokTijd(out.pauzeTot)} en zoekt daarna ${VOORZICHTIG_UUR} uur lang minder vaak.` : '';
      try { await ntfy({ title: 'Tesla-alarm: storing', message: `${foutenOpRij} checks op rij mislukt.\nLaatste fout: ${data.fout}${uitleg}`, priority: 3, tags: ['warning'] }); await chrome.storage.local.set({ storingGemeld: true }); } catch (e) {}
    }
  } else {
    if (st.storingGemeld) {
      try { await ntfy({ title: 'Tesla-alarm: weer in orde', message: 'De voorraadcheck werkt weer.', priority: 2, tags: ['white_check_mark'] }); } catch (e) {}
      await chrome.storage.local.set({ storingGemeld: false });
    }
    foutenOpRij = 0;
    await chrome.storage.local.remove(['blokkadesOpRij', 'pauzeTot', 'pauzeReden']);
    const { voorzichtigTot } = await chrome.storage.local.get('voorzichtigTot');
    if (voorzichtigTot && voorzichtigTot <= Date.now()) {
      await chrome.storage.local.remove('voorzichtigTot');
      try { await ntfy({ title: 'Tesla-alarm: weer normaal zoeken', message: `${VOORZICHTIG_UUR} uur zonder nieuwe blokkade: de extensie zoekt weer volgens je gewone instelling.`, priority: 2, tags: ['white_check_mark'] }); } catch (e) {}
    }
    const res = data.res, nu = Date.now(), DAG = 24 * 3600e3;

    // Geheugen. bekend: elke auto die ooit in de voorraad stond (ook buiten de filters).
    // gemeld: auto's waarvoor een push is verstuurd, met de prijs van dat moment.
    const eersteKeer = !st.bekend;
    const bekend = st.bekend || {};
    const gemeld = {};
    for (const [s, w] of Object.entries(st.gemeld || {})) gemeld[s] = typeof w === 'number' ? { t: w } : w;   // oud formaat (v4.2)

    // Geschiedenis: per auto de eigenschappen, wanneer hij voor het eerst en laatst online stond,
    // prijswijzigingen en (als hij weg is) wanneer hij van de site verdween. Blijft 2 jaar bewaard.
    const geschiedenis = st.geschiedenis || {};
    let geschiedenisGewijzigd = !st.geschiedenis;
    const omzetten = st.prijsBron !== 'actueel' && !!st.bekend;

    const gezocht = [inst.zoekNieuw && 'new', inst.zoekOccasion && 'used'].filter(Boolean);
    const nuAanwezig = new Set(), teMelden = [], voorraad = [];
    // aanbodwijzigingen (alle auto's, ook buiten je filters): erbij = nieuw of terug na WEG_MELDEN_NA gemiste checks
    const erbij = [], eraf = [];
    const bekendeSoorten = new Set(Object.values(bekend).map(b => b.soort));   // soort net aangezet: niet alles als "erbij" tellen
    for (const c of res) {
      const s = sleutelVan(c, c.soort);
      if (nuAanwezig.has(s)) continue;
      nuAanwezig.add(s);
      const isNieuw = !bekend[s], wasWeg = bekend[s]?.weg || 0;
      const b = bekend[s] || (bekend[s] = { eerst: eersteKeer ? 0 : nu });
      if (!eersteKeer && bekendeSoorten.has(c.soort) && (isNieuw || wasWeg >= WEG_MELDEN_NA)) erbij.push({ s, terug: !isNieuw });
      b.soort = c.soort;
      // terug van weggeweest: minstens 12 geslaagde checks en 6 uur uit de voorraad
      // of eerder als we al "verdwenen" hebben gepusht
      const terug = ((b.weg || 0) >= 12 && nu - (b.wegSinds || nu) > 6 * 3600e3) || !!gemeld[s]?.wegGemeld;
      delete b.weg; delete b.wegSinds;
      b.laatst = nu;
      const r = redenen(c, c.soort, inst), g = gemeld[s];
      if (omzetten) {      // eenmalig (v5.10): opgeslagen adviesprijzen vervangen door de actuele prijs, zonder prijsdaling-push
        if (g?.prijs) g.prijs = Number(c.TotalPrice);
        if (geschiedenis[s]) { geschiedenis[s].prijzen = [[geschiedenis[s].prijzen[0][0], Number(c.TotalPrice)]]; geschiedenisGewijzigd = true; }
      }
      const bijna = bijnaRedenen(c, c.soort, inst, r);      // null of bv. ['geen trekhaak']
      let soortMelding = null;
      if (!r.length || bijna) {
        if (!g) soortMelding = 'nieuw';
        else if (terug) soortMelding = 'terug';
        else if (inst.prijsdaling && g.prijs && Number(c.TotalPrice) <= g.prijs - 100) soortMelding = 'prijs';
      }
      if (g) { delete g.wegGemeld; g.past = !r.length || !!bijna; g.t = nu; if (!g.prijs && (!r.length || bijna)) g.prijs = Number(c.TotalPrice); }
      if (soortMelding) teMelden.push({ c, s, soortMelding, bijna });
      const prijsNu = Number(c.TotalPrice);
      let h = geschiedenis[s];
      if (!h) {
        h = geschiedenis[s] = { vin: c.VIN || '', soort: c.soort, jaar: c.Year, uitvoeringId: uitvoeringVan(c).id, uitvoering: c.TrimName || uitvoeringVan(c).label,
          kleur: kleurVan(c).label, interieur: interieurVan(c).label, velgen: velgVan(c).label, trekhaak: heeftTrekhaak(c), voorwaarde: c.soort === 'used' ? voorwaardeVan(c).label : '',
          km: c.Odometer, plaats: c.MetroName || c.City || '', eerst: b.eerst, prijzen: [[nu, prijsNu]], terug: 0 };
        geschiedenisGewijzigd = true;
      }
      if (h.verdwenen) { delete h.verdwenen; h.terug = (h.terug || 0) + 1; geschiedenisGewijzigd = true; }
      if (h.prijzen.at(-1)[1] !== prijsNu) { h.prijzen.push([nu, prijsNu]); if (h.prijzen.length > 30) h.prijzen.splice(1, 1); geschiedenisGewijzigd = true; }
      h.km = c.Odometer;
      voorraad.push({ sleutel: s, vin: c.VIN || '', soort: c.soort, jaar: c.Year, uitvoering: c.TrimName || uitvoeringVan(c).label, kleur: kleurVan(c).label, interieur: interieurVan(c).label,
        km: c.Odometer, prijs: c.TotalPrice, velgen: velgVan(c).label, trekhaak: heeftTrekhaak(c), schade: heeftSchade(c), voorwaarde: voorwaardeVan(c).label, plaats: c.MetroName || c.City || '', eerst: b.eerst, redenen: r, bijna: bijnaRedenen(c, c.soort, inst, r), link: linkVan(c, c.soort) });
    }
    // auto's die bij de omzetting niet te zien waren: oude adviesprijs vergeten, wordt opnieuw gezet zodra ze terug zijn
    if (omzetten) for (const k in gemeld) if (!nuAanwezig.has(k)) delete gemeld[k].prijs;
    const wegMelden = [];
    for (const s in bekend) {
      const b = bekend[s];
      if (nuAanwezig.has(s)) continue;
      if (b.soort && !gezocht.includes(b.soort)) continue;      // deze soort is nu niet doorzocht
      b.weg = (b.weg || 0) + 1; b.wegSinds = b.wegSinds || nu;
      // gemelde auto die bij de laatste keer zien aan je eisen voldeed (of bijna) en nu weg is;
      // precies bij de 2e gemiste check, zodat auto's die al lang weg zijn niet alsnog gemeld worden
      const g = gemeld[s];
      if (inst.wegMelden !== false && g && !g.wegGemeld && g.past !== false && b.weg === WEG_MELDEN_NA) wegMelden.push({ s, b, g });
      if (b.weg === WEG_MELDEN_NA) eraf.push({ s, b });
      // van de site verdwenen: zelfde drempel als bij "weer beschikbaar" (12 checks én 6 uur weg)
      const h = geschiedenis[s];
      if (h && !h.verdwenen && b.weg >= 12 && nu - b.wegSinds > 6 * 3600e3) { h.verdwenen = b.laatst; geschiedenisGewijzigd = true; }
      if (nu - (b.laatst || 0) > 30 * DAG) delete bekend[s];
    }
    for (const s in gemeld) if (nu - gemeld[s].t > 30 * DAG) delete gemeld[s];
    for (const s in geschiedenis) if (geschiedenis[s].verdwenen && nu - geschiedenis[s].verdwenen > 730 * DAG) { delete geschiedenis[s]; geschiedenisGewijzigd = true; }

    // Extra controle tegen dubbele pushes: wat de laatste 48 uur al op het ntfy-topic stond
    let opNtfy = '';
    if (teMelden.some(m => m.soortMelding === 'nieuw')) { try { opNtfy = await (await fetch(`https://ntfy.sh/${encodeURIComponent(inst.topic)}/json?poll=1&since=48h`)).text(); } catch (e) {} }

    let verstuurd = 0; const fouten = [];
    for (const { c, s, soortMelding, bijna } of teMelden) {
      const prijs = Number(c.TotalPrice), vorige = gemeld[s]?.prijs;
      if (soortMelding === 'nieuw' && c.VIN && opNtfy.includes(c.VIN)) { gemeld[s] = { t: nu, prijs }; continue; }
      const u = uitvoeringVan(c), k = kleurVan(c), occ = c.soort === 'used';
      const regels = [soortMelding === 'prijs' ? `€ ${prijs} (was € ${vorige})` : `€ ${prijs}`, `Bouwjaar: ${c.Year}`];
      if (toonKm(c.soort, c.Odometer)) regels.push(`Km-stand: ${Number(c.Odometer).toLocaleString('nl-NL')} ${String(c.OdometerType || 'km').toLowerCase()}`);
      regels.push(`Interieur: ${interieurVan(c).label}`, `Velgen: ${optieNaam(c, 'WHEELS') || velgVan(c).label}`);
      if (heeftTrekhaak(c)) regels.push('Trekhaak: ja');
      if (occ) regels.push(`Voorwaarde: ${voorwaardeVan(c).label}`);
      regels.push(`Locatie: ${c.MetroName || c.City || 'onbekend'}`, `VIN: ${c.VIN || 'onbekend'}`);
      const kop = { nieuw: '', terug: 'Weer beschikbaar: ', prijs: `Prijsverlaging € ${vorige - prijs}: ` }[soortMelding] + (bijna ? `Bijna-treffer (${bijna.join(', ')}): ` : '');
      try {
        await ntfy({ title: `${kop}Tesla Model Y ${occ ? 'occasion ' : isDemo(c.soort, c.Odometer) ? 'demo ' : ''}${c.TrimName || u.label} — ${k.label}`, message: regels.join('\n'), priority: 4, tags: [soortMelding === 'prijs' ? 'chart_with_downwards_trend' : 'car', occ ? 'recycle' : 'zap'], click: linkVan(c, c.soort) });
        verstuurd++; gemeld[s] = { t: nu, prijs };
      } catch (e) { fouten.push(`${c.VIN}: ${e.message}`); }
    }
    for (const { s, b, g } of wegMelden) {
      const a = geschiedenis[s] || {}, occ = a.soort === 'used';
      a.prijs = a.prijzen?.at(-1)?.[1];
      const tijd = t => new Date(t).toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
      const regels = [b.eerst ? `Stond ${duurTekst(b.laatst - b.eerst)} online (${tijd(b.eerst)} – ${tijd(b.laatst)})` : `Laatst gezien ${tijd(b.laatst)}`,
        `€ ${a.prijs || g.prijs || '?'} · Bouwjaar: ${a.jaar || '?'}` + (toonKm(a.soort, a.km) ? ` · ${Number(a.km).toLocaleString('nl-NL')} km` : '')];
      if (a.plaats) regels.push(`Locatie: ${a.plaats}`);
      if (a.vin) regels.push(`VIN: ${a.vin}`);
      regels.push('Waarschijnlijk verkocht of gereserveerd. Komt hij terug, dan krijg je een melding.');
      try {
        await ntfy({ title: `Verdwenen: Tesla Model Y ${occ ? 'occasion ' : ''}${a.uitvoering || ''} — ${a.kleur || ''}`, message: regels.join('\n'), priority: 3, tags: ['wastebasket'] });
        g.wegGemeld = nu; verstuurd++;
      } catch (e) { fouten.push(`verdwenen ${a.vin || s}: ${e.message}`); }
    }
    for (const v of voorraad) v.gemeld = gemeld[v.sleutel]?.t || 0;
    const matches = voorraad.filter(v => !v.redenen.length).length, bijnaAantal = voorraad.filter(v => v.bijna).length;

    // Aanbodlogboek (altijd bijgehouden, 3 dagen) voor de aanbod-push en het dagoverzicht
    const naamVan = s => { const h = geschiedenis[s] || {}; return `${h.soort === 'used' ? 'occasion ' : ''}${korteNaam(h.uitvoering)} — ${h.kleur || '?'}`; };
    const prijsVan = s => geschiedenis[s]?.prijzen?.at(-1)?.[1];
    const apart = new Set([...teMelden.map(m => m.s).filter(s => gemeld[s]?.t === nu), ...wegMelden.filter(m => m.g.wegGemeld === nu).map(m => m.s)]);
    const nieuweLog = [
      ...erbij.map(({ s, terug }) => ({ t: nu, r: '+', s, naam: naamVan(s), prijs: prijsVan(s), terug, past: !(voorraad.find(v => v.sleutel === s)?.redenen.length) })),
      ...eraf.map(({ s, b }) => ({ t: nu, r: '-', s, naam: naamVan(s), prijs: prijsVan(s), duur: b.eerst ? b.laatst - b.eerst : 0, past: gemeld[s]?.past === true })),
    ];
    const aanbodLog = [...(st.aanbodLog || []).filter(e => nu - e.t < 3 * DAG), ...nieuweLog];
    const regelVan = e => `${e.r === '+' ? '+' : '−'} ${e.naam}${e.prijs ? ` · € ${Number(e.prijs).toLocaleString('nl-NL')}` : ''}`
      + (e.r === '+' && e.terug ? ' (weer terug)' : '') + (e.r === '-' && e.duur ? ` (stond ${duurTekst(e.duur)} online)` : '') + (e.past ? ' ★' : '');
    const totaal = `nu ${res.length} Model Y's`;
    if (inst.aanbodMelden) {
      const lijst = nieuweLog.filter(e => !apart.has(e.s));
      if (lijst.length) {
        const plus = lijst.filter(e => e.r === '+').length, min = lijst.length - plus;
        const regels = [...lijst.slice(0, 15).map(regelVan), ...(lijst.length > 15 ? [`… en nog ${lijst.length - 15}`] : []),
          `Nu online: ${res.length} Model Y's, waarvan ${matches} binnen je filters.`];
        try {
          await ntfy({ title: `Aanbod gewijzigd: ${[plus && `+${plus}`, min && `−${min}`].filter(Boolean).join(' ')} · ${totaal}`, message: regels.join('\n'), priority: 2, tags: ['bar_chart'] });
          verstuurd++;
        } catch (e) { fouten.push(`aanbod: ${e.message}`); }
      }
    }
    // Dagoverzicht: eenmaal per dag, bij de eerste check vanaf het ingestelde uur
    let dagOverzichtT = null;
    const vandaag = d => new Date(d).toDateString();
    if (inst.dagOverzicht && new Date(nu).getHours() >= Number(inst.dagOverzichtUur ?? 20) && (!st.dagOverzichtT || vandaag(st.dagOverzichtT) !== vandaag(nu))) {
      const vanaf = Math.max(st.dagOverzichtT || 0, nu - DAG);
      const periode = aanbodLog.filter(e => e.t > vanaf);
      const plus = periode.filter(e => e.r === '+'), min = periode.filter(e => e.r === '-');
      const regels = [];
      if (plus.length) regels.push(`Bijgekomen (${plus.length}):`, ...plus.slice(0, 20).map(regelVan), ...(plus.length > 20 ? [`… en nog ${plus.length - 20}`] : []));
      if (min.length) regels.push(`${plus.length ? '\n' : ''}Verdwenen (${min.length}):`, ...min.slice(0, 20).map(regelVan), ...(min.length > 20 ? [`… en nog ${min.length - 20}`] : []));
      if (!periode.length) regels.push(`Geen wijzigingen sinds ${new Date(vanaf).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}.`);
      regels.push(`\nNu online: ${res.length} Model Y's, waarvan ${matches} binnen je filters${bijnaAantal ? ` en ${bijnaAantal} bijna` : ''}.`);
      if (periode.some(e => e.past)) regels.push('★ = binnen je filters');
      try {
        await ntfy({ title: `Dagoverzicht: ${periode.length ? [plus.length && `+${plus.length}`, min.length && `−${min.length}`].filter(Boolean).join(' ') : 'geen wijzigingen'} · ${totaal}`, message: regels.join('\n'), priority: 2, tags: ['calendar'] });
        verstuurd++; dagOverzichtT = nu;
      } catch (e) { fouten.push(`dagoverzicht: ${e.message}`); }
    }
    await chrome.storage.local.set({ gemeld, bekend, voorraad, aanbodLog, prijsBron: 'actueel', ...(dagOverzichtT ? { dagOverzichtT } : {}), ...(geschiedenisGewijzigd ? { geschiedenis } : {}) });
    out = { resultaten: res.length, nieuw: res.filter(c => c.soort === 'new').length, occasions: res.filter(c => c.soort === 'used').length, zochtNieuw: !!inst.zoekNieuw, zochtOccasion: !!inst.zoekOccasion, matches, bijna: bijnaAantal, verstuurd, al_gemeld: matches + bijnaAantal - verstuurd - fouten.length, fouten, viaTab: !!data.viaTab };
  }

  out.tijd = new Date().toLocaleString('nl-NL');
  await chrome.storage.local.set({ laatste: out, foutenOpRij });
  await toonBadge(out, inst);
  return out;
}

// Badge op het icoon: rood bij fout/pauze, oranje in de veiligheidsmodus (met het aantal
// matches, of de minimale zoektijd als er geen matches zijn), anders groen.
// Meldingen gepauzeerd: grijze badge (met het aantal matches, anders "uit").
async function toonBadge(out, inst) {
  const { voorzichtigTot, pushPauze } = await chrome.storage.local.get(['voorzichtigTot', 'pushPauze']);
  const [van, tot] = zoekGrenzen(inst, true), normaal = intervalGrenzen(inst);
  const veilig = !out.fout && voorzichtigTot > Date.now() && (van !== normaal[0] || tot !== normaal[1]);
  const stil = !out.fout && pushGepauzeerd(pushPauze);
  chrome.action.setBadgeText({ text: out.fout ? (out.pauzeTot ? '⏸' : '!') : out.matches ? String(out.matches) : stil ? 'uit' : veilig ? `${van}m` : '' });
  chrome.action.setBadgeBackgroundColor({ color: out.fout ? '#b00020' : stil ? '#6b7280' : veilig ? '#d97706' : '#1a7f37' });
  chrome.action.setTitle({ title: 'Tesla voorraad-alarm'
    + (stil ? ` · meldingen ${pauzeTekst(pushPauze)}` : '')
    + (veilig ? ` · veiligheidsmodus tot ${new Date(voorzichtigTot).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' })} (om de ${van}–${tot} min)` : '') });
}
// pauze aan- of uitgezet in de popup: badge meteen bijwerken; einde van een pauze: ook
async function badgeOpnieuw() { const { laatste } = await chrome.storage.local.get('laatste'); if (laatste) await toonBadge(laatste, await instellingen()); }
chrome.storage.onChanged.addListener((w, gebied) => {
  if (gebied !== 'local' || !w.pushPauze) return;
  badgeOpnieuw();
  const p = w.pushPauze.newValue;
  chrome.alarms.clear('pauzeEinde');
  if (p?.tot) chrome.alarms.create('pauzeEinde', { when: p.tot + 1000 });
});

// Geen vast ritme: na elke check kiezen we het volgende moment opnieuw,
// willekeurig tussen de ingestelde grenzen (bv. tussen 1 en 7 minuten).
// Na een blokkade door Tesla: een dag lang minimaal veiligMin minuten (standaard 20).
async function planVolgende({ direct = false } = {}) {
  const inst = await instellingen();
  const { pauzeTot, voorzichtigTot } = await chrome.storage.local.get(['pauzeTot', 'voorzichtigTot']);
  const voorzichtig = voorzichtigTot > Date.now();
  const [van, tot] = zoekGrenzen(inst, voorzichtig);
  let wachtMin = direct ? 0.1 : van + Math.random() * (tot - van);
  // tijdens een pauze na een weigering van Tesla: pas daarna, ook met wat speling
  if (pauzeTot && pauzeTot > Date.now()) wachtMin = Math.max(wachtMin, (pauzeTot - Date.now()) / 60e3 + Math.random() * 5);
  chrome.alarms.create('check', { when: Date.now() + wachtMin * 60e3 });
  await chrome.storage.local.set({ alarmInterval: planSleutel(inst), volgendeCheck: Date.now() + wachtMin * 60e3 });
}

const planSleutel = inst => `${intervalGrenzen(inst).join('-')}|${veiligMinVan(inst)}`;

// Bij opstarten: alleen een nieuw moment kiezen als er geen (geldig) alarm meer staat
async function zorgVoorAlarm() {
  try { await zorgVoorTopic(); } catch (e) {}     // eerste installatie: eigen ntfy-topic aanmaken
  const bestaand = await chrome.alarms.get('check');
  if (!bestaand || bestaand.periodInMinutes) await planVolgende({ direct: !bestaand });   // periodInMinutes = oud vast ritme (≤ v4.6)
}
chrome.runtime.onInstalled.addListener(zorgVoorAlarm);
chrome.runtime.onStartup.addListener(zorgVoorAlarm);
// andere frequentie gekozen: meteen volgens de nieuwe frequentie plannen
chrome.storage.onChanged.addListener(async (wijz, gebied) => {
  if (gebied !== 'sync' || !wijz.instellingen) return;
  const { alarmInterval } = await chrome.storage.local.get('alarmInterval');
  if (planSleutel(wijz.instellingen.newValue || {}) !== alarmInterval) planVolgende();
});
chrome.alarms.onAlarm.addListener(async a => {
  if (a.name === 'pauzeEinde') { await chrome.storage.local.remove('pushPauze'); return; }
  if (a.name !== 'check') return;
  await planVolgende();          // eerst het volgende moment vastleggen, ook als deze check misgaat
  await check(false);
  await planVolgende();          // opnieuw, zodat een zojuist ingestelde pauze meetelt
});

chrome.runtime.onMessage.addListener((msg, _s, antwoord) => {
  if (msg === 'nuChecken') { check(true).then(antwoord); return true; }
  if (msg === 'testMelding') {
    ntfy({ title: 'Tesla-alarm: testmelding', message: 'Deze melding komt goed aan op dit topic.', priority: 3, tags: ['bell'] }, { altijd: true })
      .then(() => antwoord({ ok: true }), e => antwoord({ fout: e.message }));
    return true;
  }
});
