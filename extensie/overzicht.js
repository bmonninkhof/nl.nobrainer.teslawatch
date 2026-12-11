const $ = id => document.getElementById(id);
const WEEK = 7 * 24 * 3600e3;
const datum = t => t ? new Date(t).toLocaleString('nl-NL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const dag = t => t ? new Date(t).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'numeric' }) : 'stond er al';
const getal = n => n == null || n === '' ? '' : Number(n).toLocaleString('nl-NL');
const isNieuw = a => a.eerst && Date.now() - a.eerst < WEEK;
const dagVerschil = t => { const d = new Date(t), v = new Date(); d.setHours(0, 0, 0, 0); v.setHours(0, 0, 0, 0); return Math.round((v - d) / 864e5); };
const isVandaag = a => !!a.eerst && dagVerschil(a.eerst) === 0;
const klok = t => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const wanneer = t => !t ? 'stond er al' : dagVerschil(t) === 0 ? 'vandaag' : dagVerschil(t) === 1 ? 'gisteren' : dag(t);
const occ = a => a.soort === 'used';
const mk = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const k of kids) if (k != null) e.append(k); return e; };
const swatch = kleur => mk('span', { className: 'swatch', title: kleur, style: `background:${LAK[kleur] || 'repeating-linear-gradient(45deg,#bbb 0 3px,#ddd 3px 6px)'}` });
const isAwd = a => /all-wheel|awd/i.test(a.uitvoering || '');

// Kolommen. tekst: wat in de cel staat; waarden: waarop de vinkjeslijst filtert (kan meerdere zijn);
// sorteer: waarde om op te sorteren; getal: kolom krijgt ook een "van – tot"-filter.
const KOLOMMEN = [
  { id: 'link', kop: '', tekst: a => a.vin ? 'Advertentie ' + a.vin : 'Voorraad op tesla.com', link: true },
  { id: 'eerst', kop: 'Eerst gezien', tekst: a => !a.eerst ? 'stond er al' : dagVerschil(a.eerst) <= 1 ? `${wanneer(a.eerst)} ${klok(a.eerst)}` : datum(a.eerst),
    waarden: a => [wanneer(a.eerst)], sorteer: a => a.eerst || 0,
    cel: (a, tekst) => isVandaag(a) ? mk('span', { className: 'badge nieuw', textContent: 'vandaag ' + klok(a.eerst), style: 'margin-left:0' }) : tekst },
  { id: 'soort', kop: 'Soort', tekst: a => occ(a) ? 'Occasion' : isDemo(a.soort, a.km) ? 'Demo' : 'Nieuw' },
  { id: 'uitvoering', kop: 'Uitvoering', tekst: a => a.uitvoering, cel: a => mk('span', {}, a.uitvoering, isAwd(a) ? mk('span', { className: 'badge awd', textContent: 'AWD' }) : null) },
  { id: 'kleur', kop: 'Kleur', tekst: a => a.kleur, cel: a => mk('span', { style: 'display:inline-flex;gap:7px;align-items:center' }, swatch(a.kleur), a.kleur) },
  { id: 'jaar', kop: 'Jaar', tekst: a => a.jaar, sorteer: a => Number(a.jaar), getal: true, klasse: 'num' },
  { id: 'km', kop: 'Km-stand', tekst: a => toonKm(a.soort, a.km) ? getal(a.km) : '', sorteer: a => toonKm(a.soort, a.km) ? Number(a.km) : -1, getal: a => toonKm(a.soort, a.km) ? Number(a.km) : null, klasse: 'num' },
  { id: 'prijs', kop: 'Prijs', tekst: a => '€ ' + getal(a.prijs), sorteer: a => Number(a.prijs), getal: a => Number(a.prijs), klasse: 'num' },
  { id: 'status', kop: null,
    tekst: a => a.bijna ? `bijna-treffer: ${a.bijna.join(', ')}` + (a.gemeld ? ' · gemeld ' + datum(a.gemeld) : '') : a.redenen.length ? a.redenen.join(', ') : (a.gemeld ? 'gemeld ' + datum(a.gemeld) : 'nog niet gemeld'),
    waarden: a => a.bijna ? ['bijna-treffer', a.gemeld ? 'gemeld' : 'nog niet gemeld'] : a.redenen.length ? a.redenen : [a.gemeld ? 'gemeld' : 'nog niet gemeld'],
    sorteer: a => a.bijna ? 'bijna ' + (a.gemeld || 0) : a.redenen.length ? a.redenen.join(', ') : String(a.gemeld || 0),
    klasse: a => a.redenen.length && !a.bijna ? 'wrap reden' : 'wrap',
    cel: (a, tekst) => a.redenen.length && !a.bijna ? mk('span', { className: 'redenen' }, ...a.redenen.map(r => mk('span', { className: 'reden', textContent: r }))) : mk('span', { className: 'status ' + (a.bijna ? 'bijna' : a.gemeld ? 'ja' : 'grijs') }, tekst) },
  { id: 'interieur', kop: 'Interieur', tekst: a => a.interieur },
  { id: 'velgen', kop: 'Velgen', tekst: a => a.velgen },
  { id: 'trekhaak', kop: 'Trekhaak', tekst: a => a.trekhaak ? 'ja' : 'nee' },
  { id: 'voorwaarde', kop: 'Voorwaarde', tekst: a => occ(a) ? (a.voorwaarde || (a.schade ? 'schade gemeld' : 'geen schade')) : '' },
  { id: 'plaats', kop: 'Plaats', tekst: a => a.plaats },
];
const waardenVan = (k, a) => (k.waarden ? k.waarden(a) : [String(k.tekst(a) ?? '')]).map(w => w === '' ? '(leeg)' : String(w));
const getalVan = (k, a) => typeof k.getal === 'function' ? k.getal(a) : Number(k.tekst(a));
const sorteerVan = (k, a) => k.sorteer ? k.sorteer(a) : String(k.tekst(a) ?? '');
const vergelijk = (x, y) => typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'nl', { numeric: true });

// Filter- en sorteerstand per tabel, onthouden in deze browser
const OPSLAG = 'overzichtFilters';
let staat = {};
try { staat = JSON.parse(localStorage.getItem(OPSLAG) || '{}'); } catch (e) {}
const bewaar = () => { try { localStorage.setItem(OPSLAG, JSON.stringify(staat)); } catch (e) {} };
const VERBORGEN_STANDAARD = ['plaats', 'voorwaarde'];
const staatVan = naam => { const s = (staat[naam] ||= { sorteer: null, uit: {}, bereik: {} }); s.verborgen ||= [...VERBORGEN_STANDAARD]; return s; };   // uit: kolom → weggevinkte waarden

function filterActief(s, kolId) {
  const b = s.bereik[kolId];
  return !!((s.uit[kolId] || []).length || (b && (b.van !== '' && b.van != null || b.tot !== '' && b.tot != null)));
}

function pastFilter(s, a, behalveKol) {
  for (const k of KOLOMMEN) {
    if (k.id === behalveKol) continue;
    const uit = s.uit[k.id];
    if (uit && uit.length && waardenVan(k, a).every(w => uit.includes(w))) return false;
    const b = s.bereik[k.id];
    if (b && k.getal) {
      const g = getalVan(k, a);
      if (b.van !== '' && b.van != null && !(g >= Number(b.van))) return false;
      if (b.tot !== '' && b.tot != null && !(g <= Number(b.tot))) return false;
    }
  }
  return true;
}

// ---------- het filtermenu (zoals het ▾-menu in Excel)
let menu = null;
function sluitMenu() { if (menu) { menu.remove(); menu = null; } }
document.addEventListener('mousedown', e => { if (menu && !menu.contains(e.target) && !e.target.closest('.filterknop, .kolomknop')) sluitMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') sluitMenu(); });

function openMenu(knop, tabelNaam, k, rijen) {
  sluitMenu();
  const s = staatVan(tabelNaam);
  menu = document.createElement('div');
  menu.className = 'menu';
  const knopRij = (tekst, actie) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'menuregel'; b.textContent = tekst; b.onclick = actie; menu.appendChild(b); };
  const oplopend = k.getal || k.id === 'eerst' ? 'Sorteren van klein naar groot' : 'Sorteren van A naar Z';
  const aflopend = k.getal || k.id === 'eerst' ? 'Sorteren van groot naar klein' : 'Sorteren van Z naar A';
  knopRij('↑ ' + oplopend, () => { s.sorteer = { kol: k.id, richting: 1 }; bewaar(); sluitMenu(); toon(); });
  knopRij('↓ ' + aflopend, () => { s.sorteer = { kol: k.id, richting: -1 }; bewaar(); sluitMenu(); toon(); });
  menu.appendChild(document.createElement('hr'));

  let van, tot;
  if (k.getal) {
    const r = document.createElement('div'); r.className = 'bereik';
    const b = s.bereik[k.id] || {};
    van = Object.assign(document.createElement('input'), { type: 'number', placeholder: 'van', value: b.van ?? '' });
    tot = Object.assign(document.createElement('input'), { type: 'number', placeholder: 't/m', value: b.tot ?? '' });
    r.append(van, ' – ', tot); menu.appendChild(r);
  }

  // waarden met aantallen, op basis van de rijen die door de andere filters komen
  const tel = new Map();
  for (const a of rijen.filter(a => pastFilter(s, a, k.id))) for (const w of new Set(waardenVan(k, a))) tel.set(w, (tel.get(w) || 0) + 1);
  for (const w of s.uit[k.id] || []) if (!tel.has(w)) tel.set(w, 0);
  const lijst = [...tel.keys()].sort((x, y) => {
    if (k.getal || k.id === 'eerst') {
      const ax = rijen.find(a => waardenVan(k, a).includes(x)), ay = rijen.find(a => waardenVan(k, a).includes(y));
      if (ax && ay) return vergelijk(sorteerVan(k, ax), sorteerVan(k, ay));
    }
    return vergelijk(x, y);
  });

  const zoek = Object.assign(document.createElement('input'), { type: 'search', placeholder: 'Zoeken' });
  zoek.className = 'zoek'; menu.appendChild(zoek);
  const vak = document.createElement('div'); vak.className = 'waarden'; menu.appendChild(vak);
  const uit = new Set(s.uit[k.id] || []);
  const alles = document.createElement('label');
  const allesVink = Object.assign(document.createElement('input'), { type: 'checkbox' });
  alles.append(allesVink, ' (Alles selecteren)'); alles.className = 'alles'; vak.appendChild(alles);
  const vinken = [];
  for (const w of lijst) {
    const l = document.createElement('label');
    const v = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !uit.has(w) });
    v.dataset.w = w;
    const aantal = document.createElement('span'); aantal.className = 'aantal'; aantal.textContent = tel.get(w);
    l.append(v, ' ' + w + ' ', aantal); vak.appendChild(l); vinken.push(v);
  }
  const zichtbaar = () => vinken.filter(v => v.parentElement.style.display !== 'none');
  const werkAllesBij = () => { const z = zichtbaar(); allesVink.checked = z.length > 0 && z.every(v => v.checked); allesVink.indeterminate = !allesVink.checked && z.some(v => v.checked); };
  allesVink.onchange = () => { for (const v of zichtbaar()) v.checked = allesVink.checked; };
  vak.addEventListener('change', e => { if (e.target !== allesVink) werkAllesBij(); });
  zoek.oninput = () => { const q = zoek.value.trim().toLowerCase(); for (const v of vinken) v.parentElement.style.display = !q || v.dataset.w.toLowerCase().includes(q) ? '' : 'none'; werkAllesBij(); };
  werkAllesBij();

  const onder = document.createElement('div'); onder.className = 'onder';
  const wis = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Filter wissen', className: 'tweede' });
  const ok = Object.assign(document.createElement('button'), { type: 'button', textContent: 'OK' });
  wis.onclick = () => { delete s.uit[k.id]; delete s.bereik[k.id]; bewaar(); sluitMenu(); toon(); };
  ok.onclick = () => {
    const weg = vinken.filter(v => !v.checked).map(v => v.dataset.w);
    if (weg.length) s.uit[k.id] = weg; else delete s.uit[k.id];
    if (k.getal) { if (van.value !== '' || tot.value !== '') s.bereik[k.id] = { van: van.value, tot: tot.value }; else delete s.bereik[k.id]; }
    bewaar(); sluitMenu(); toon();
  };
  zoek.onkeydown = e => { if (e.key === 'Enter') ok.click(); };
  onder.append(wis, ok); menu.appendChild(onder);

  document.body.appendChild(menu);
  const r = knop.getBoundingClientRect();
  menu.style.top = (window.scrollY + r.bottom + 4) + 'px';
  menu.style.left = Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - menu.offsetWidth - 8)) + 'px';
  zoek.focus();
}

// ---------- kolommen tonen / verbergen
function kolommenMenu(knop, naam, laatsteKolom) {
  sluitMenu();
  const s = staatVan(naam);
  menu = mk('div', { className: 'menu' });
  menu.append(mk('div', { className: 'uitleg', textContent: 'Kolommen in deze tabel', style: 'padding:4px 6px 6px' }));
  const lijst = mk('div', { className: 'waarden', style: 'max-height:none' });
  for (const k of KOLOMMEN.filter(k => !k.link)) {
    const cb = mk('input', { type: 'checkbox', checked: !s.verborgen.includes(k.id) });
    cb.onchange = () => {
      s.verborgen = cb.checked ? s.verborgen.filter(x => x !== k.id) : [...s.verborgen, k.id];
      if (!cb.checked) { delete s.uit[k.id]; delete s.bereik[k.id]; }      // geen onzichtbaar filter laten staan
      bewaar(); const open = menu.dataset.kol; toon(); kolommenMenu(document.querySelector(`.kolomknop[data-tabel="${naam}"]`) || knop, naam, laatsteKolom); menu.dataset.kol = open;
    };
    lijst.append(mk('label', {}, cb, k.id === 'status' ? laatsteKolom : k.kop));
  }
  const terug = mk('button', { type: 'button', className: 'tweede', textContent: 'Standaard' });
  terug.onclick = () => { s.verborgen = [...VERBORGEN_STANDAARD]; bewaar(); sluitMenu(); toon(); };
  const ok = mk('button', { type: 'button', textContent: 'Klaar' });
  ok.onclick = sluitMenu;
  menu.append(lijst, mk('div', { className: 'onder' }, terug, ok));
  document.body.appendChild(menu);
  const r = knop.getBoundingClientRect();
  menu.style.top = (window.scrollY + r.bottom + 4) + 'px';
  menu.style.left = Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - menu.offsetWidth - 8)) + 'px';
}

// ---------- tabel tekenen
function tabel(el, naam, rijen, laatsteKolom, leegTekst, telEl) {
  el.textContent = '';
  const s = staatVan(naam);
  // kolommen die in deze tabel helemaal leeg zijn (bv. voorwaarde bij alleen nieuwe auto's) laten we weg
  const leeg = k => ['voorwaarde', 'plaats'].includes(k.id) && rijen.every(a => !String(k.tekst(a) ?? '').trim());
  const kols = KOLOMMEN.filter(k => !leeg(k) && !s.verborgen.includes(k.id)).map(k => k.id === 'status' ? { ...k, kop: laatsteKolom } : k);
  let zicht = rijen.filter(a => pastFilter(s, a));
  const sk = s.sorteer && kols.find(k => k.id === s.sorteer.kol);
  if (sk) zicht = zicht.map((a, i) => [a, i]).sort((x, y) => vergelijk(sorteerVan(sk, x[0]), sorteerVan(sk, y[0])) * s.sorteer.richting || x[1] - y[1]).map(x => x[0]);

  const actief = kols.some(k => filterActief(s, k.id));
  telEl.textContent = '';
  const kk = mk('button', { type: 'button', className: 'kolomknop filterknop', textContent: `Kolommen${s.verborgen.length ? ` (${s.verborgen.length} verborgen)` : ''} ▾`, title: 'Kolommen tonen of verbergen' });
  kk.dataset.tabel = naam;
  kk.onclick = e => { e.stopPropagation(); menu && menu.dataset.kol === naam + ':kolommen' ? sluitMenu() : (kolommenMenu(kk, naam, laatsteKolom), menu.dataset.kol = naam + ':kolommen'); };
  if (actief || sk) {
    telEl.append(actief ? `${zicht.length} van ${rijen.length} getoond. ` : '');
    const wis = Object.assign(document.createElement('a'), { href: '#', textContent: actief ? 'Alle filters wissen' : 'Sortering wissen' });
    wis.onclick = e => { e.preventDefault(); staat[naam] = { sorteer: null, uit: {}, bereik: {}, verborgen: s.verborgen }; bewaar(); toon(); };
    telEl.appendChild(wis);
  }
  telEl.appendChild(kk);
  if (!rijen.length) { const p = document.createElement('div'); p.className = 'leeg'; p.textContent = leegTekst; el.appendChild(p); return; }

  const t = document.createElement('table');
  const kop = t.createTHead().insertRow();
  for (const k of kols) {
    const th = document.createElement('th');
    const naamKnop = Object.assign(document.createElement('span'), { className: 'kopnaam', textContent: k.kop, title: 'Klik om te sorteren' });
    naamKnop.onclick = () => { s.sorteer = s.sorteer?.kol === k.id ? (s.sorteer.richting === 1 ? { kol: k.id, richting: -1 } : null) : { kol: k.id, richting: 1 }; bewaar(); toon(); };
    if (s.sorteer?.kol === k.id) naamKnop.textContent += s.sorteer.richting === 1 ? ' ▲' : ' ▼';
    if (k.link) { th.className = 'ga'; kop.appendChild(th); continue; }
    th.appendChild(naamKnop);
    {
      const knop = Object.assign(document.createElement('button'), { type: 'button', className: 'filterknop' + (filterActief(s, k.id) ? ' actief' : ''), textContent: '▾', title: 'Filteren en sorteren' });
      knop.onclick = e => { e.stopPropagation(); menu && menu.dataset.kol === naam + k.id ? sluitMenu() : (openMenu(knop, naam, k, rijen), menu.dataset.kol = naam + k.id); };
      th.appendChild(knop);
    }
    kop.appendChild(th);
  }
  const body = t.createTBody();
  for (const a of zicht) {
    const tr = body.insertRow();
    if (isVandaag(a)) { tr.className = 'vandaag'; tr.title = 'Vandaag toegevoegd'; }
    for (const k of kols) {
      const td = tr.insertCell();
      const kl = typeof k.klasse === 'function' ? k.klasse(a) : k.klasse;
      if (kl) td.className = kl;
      if (k.link) { td.className = 'ga'; const l = mk('a', { href: a.link, target: '_blank', rel: 'noopener', title: k.tekst(a), ariaLabel: k.tekst(a) }); l.innerHTML = ICOON_LINK; td.appendChild(l); }
      else if (k.cel) td.append(k.cel(a, k.tekst(a) ?? ''));
      else td.textContent = k.tekst(a) ?? '';
    }
  }
  if (!zicht.length) { const tr = body.insertRow(); const td = tr.insertCell(); td.colSpan = kols.length; td.className = 'leeg'; td.textContent = 'Geen auto\'s met deze filters.'; }
  el.appendChild(t);
}

async function toon() {
  sluitMenu();
  const { voorraad, laatste } = await chrome.storage.local.get(['voorraad', 'laatste']);
  if (!voorraad) { $('samenvatting').textContent = 'Nog geen overzicht beschikbaar. Klik op "Nu checken".'; return; }
  let autos = voorraad.slice().sort((a, b) => (b.eerst || 0) - (a.eerst || 0) || a.prijs - b.prijs);
  const nieuw7 = autos.filter(isNieuw);
  const status = laatste?.gepauzeerd ? `Checks gepauzeerd tot ${new Date(laatste.tot).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}: Tesla weigerde de toegang. Hieronder staat de laatst opgehaalde voorraad.`
    : laatste?.fout ? `Laatste check mislukt (${laatste.tijd}): ${laatste.fout}. Hieronder staat de laatst opgehaalde voorraad.`
    : `Laatste check: ${laatste?.tijd || 'onbekend'}.`;
  $('samenvatting').textContent = status;
  $('samenvatting').classList.toggle('waarschuwing', !!(laatste?.gepauzeerd || laatste?.fout));
  const tegel = (w, l, s, accent) => mk('div', { className: 'kaart tegel', style: `--accent:${accent}` }, mk('div', { className: 'w', textContent: w }), mk('div', { className: 'l', textContent: l }), s ? mk('div', { className: 's', textContent: s }) : null);
  $('tegels').textContent = '';
  $('tegels').append(
    tegel(voorraad.length, 'auto\'s bekeken', `${voorraad.filter(a => !occ(a)).length} nieuw · ${voorraad.filter(occ).length} occasions`, 'var(--blauw)'),
    tegel(voorraad.filter(a => !a.redenen.length).length, 'binnen je filters', `${voorraad.filter(a => !a.redenen.length && a.gemeld).length} gemeld`, 'var(--groen)'),
    tegel(voorraad.filter(a => a.bijna).length, 'bijna-treffers', 'net buiten je filters', 'var(--oranje)'),
    tegel(voorraad.filter(isVandaag).length, 'vandaag toegevoegd', `${voorraad.filter(a => isVandaag(a) && !a.redenen.length).length} binnen je filters · ${nieuw7.length} in 7 dagen`, 'var(--groen)'));
  if (toegevoegd === 'vandaag') autos = autos.filter(isVandaag);
  if (toegevoegd === '7d') autos = autos.filter(isNieuw);
  toonToegevoegd();
  if ($('alleenOcc').checked) autos = autos.filter(occ);
  const treffers = autos.filter(a => !a.redenen.length || a.bijna), rest = autos.filter(a => a.redenen.length && !a.bijna);
  $('kopTreffers').textContent = `Treffers en bijna-treffers (${treffers.length})`;
  $('kopRest').textContent = `Niet gemeld: valt buiten je filters (${rest.length})`;
  tabel($('treffers'), 'treffers', treffers, 'Melding', 'Geen auto\'s binnen je filters.', $('telTreffers'));
  tabel($('rest'), 'rest', rest, 'Valt af op', 'Geen auto\'s.', $('telRest'));
}

let toegevoegd = 'alles';
try { toegevoegd = localStorage.getItem('overzichtToegevoegd') || 'alles'; } catch (e) {}
function toonToegevoegd() {
  $('toegevoegd').replaceChildren(...[['alles', 'Alles'], ['vandaag', 'Vandaag'], ['7d', '7 dagen']].map(([k, t]) => {
    const b = mk('button', { type: 'button', className: toegevoegd === k ? 'aan' : '', textContent: t });
    b.onclick = () => { toegevoegd = k; try { localStorage.setItem('overzichtToegevoegd', k); } catch (e) {} toon(); };
    return b;
  }));
}
$('alleenOcc').onchange = toon;
$('nu').onclick = async () => {
  $('nu').disabled = true; $('nu').textContent = 'Bezig…';
  await chrome.runtime.sendMessage('nuChecken');
  $('nu').disabled = false; $('nu').textContent = 'Nu checken';
  toon();
};
// een nieuwe check ververst de tabel, maar niet terwijl je een filtermenu open hebt
chrome.storage.onChanged.addListener((w, gebied) => { if (gebied === 'local' && w.voorraad && !menu) toon(); });
toon();
