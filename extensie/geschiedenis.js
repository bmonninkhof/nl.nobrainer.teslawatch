const $ = id => document.getElementById(id);
const UUR = 3600e3, DAG = 24 * UUR;
const getal = n => n == null || n === '' ? '' : Number(n).toLocaleString('nl-NL');
const datum = t => t ? new Date(t).toLocaleString('nl-NL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const klokTijd = t => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const dagKort = t => new Date(t).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'numeric' });
function duur(ms) {
  if (ms == null || isNaN(ms)) return '–';
  const u = ms / UUR;
  if (u < 1) return Math.max(1, Math.round(ms / 60e3)) + ' min';
  if (u < 48) return Math.round(u) + ' uur';
  const d = Math.floor(u / 24), r = Math.round(u - d * 24);
  return r ? `${d} d ${r} u` : `${d} d`;
}
const mediaan = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (t, n) => n ? Math.round(100 * t / n) + '%' : '–';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const k of kids) if (k != null) e.append(k); return e; };
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, tekst) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (tekst != null) e.textContent = tekst; return e; };

const swatch = kleur => el('span', { className: 'swatch', title: kleur, style: `background:${LAK[kleur] || 'repeating-linear-gradient(45deg,#bbb 0 3px,#ddd 3px 6px)'}` });

const isAwd = a => ['LRAWD', 'PAWD'].includes(a.uitvoeringId) || /all-wheel|awd|vierwiel/i.test(a.uitvoering || '');
const KM = [[0, 10000, '< 10.000 km'], [10000, 20000, '10.000 – 20.000 km'], [20000, 40000, '20.000 – 40.000 km'], [40000, 80000, '40.000 – 80.000 km'], [80000, Infinity, '≥ 80.000 km']];
const kenmerk = {
  uitvoering: a => a.uitvoering, kleur: a => a.kleur, jaar: a => String(a.jaar), voorwaarde: a => a.voorwaarde || '(nieuw)', interieur: a => a.interieur,
  aandrijving: a => isAwd(a) ? 'Vierwielaandrijving (AWD)' : 'Achterwielaandrijving (RWD)',
  trekhaak: a => a.trekhaak ? 'met trekhaak' : 'zonder trekhaak', soortNaam: a => a.soort === 'used' ? 'Occasion' : 'Nieuw',
  kmKlasse: a => a.soort !== 'used' ? '(nieuw)' : (KM.find(([v, t]) => a.km >= v && a.km < t) || KM[0])[2],
  prijsKlasse: a => { const p = a.prijzen[0][1], v = Math.floor(p / 5000) * 5000; return `€ ${getal(v)} – ${getal(v + 4999)}`; },
};
const volgorde = { kmKlasse: x => KM.findIndex(k => k[2] === x), prijsKlasse: x => Number(x.replace(/\D/g, '').slice(0, 6)) };

// ---------- filters (onthouden per browser) ----------
const STANDAARD_F = { voorkeur: false, aandrijving: '', soort: '', periode: 0, status: '', venster: 3, uitvoeringen: [], kleuren: [] };
let F = { ...STANDAARD_F };
try { F = { ...STANDAARD_F, ...JSON.parse(localStorage.getItem('geschiedenisFilters') || '{}') }; } catch (e) {}
const bewaar = () => { try { localStorage.setItem('geschiedenisFilters', JSON.stringify(F)); } catch (e) {} };
let sorteer = { kol: 'mediaan', richting: 1 };
let toonAantal = 60;
let inst = { ...STANDAARD };

// Waarom past een auto niet bij al je instellingen uit de popup? Leeg = voorkeur, net als een
// treffer op de overzichtspagina (nieuw/occasion, uitvoering, kleur, interieur, velgen, bouwjaar, km-stand, trekhaak, voorwaarde)
function nietVoorkeur(a) {
  const r = [], occ = a.soort === 'used', jaar = Number(a.jaar);
  if (!(occ ? inst.zoekOccasion : inst.zoekNieuw)) r.push(occ ? 'occasions staan uit' : 'nieuw staat uit');
  if (!inst.uitvoeringen.includes(a.uitvoeringId || 'overig')) r.push('uitvoering');
  if (!inst.kleuren.includes(KLEUREN.find(x => x.label === a.kleur)?.id || 'overig')) r.push(`kleur ${a.kleur}`);
  if (!inst.interieur.includes(INTERIEURS.find(x => x.label === a.interieur)?.id || 'overig')) r.push(`interieur ${String(a.interieur || '?').toLowerCase()}`);
  if (a.velgen && !inst.velgen.includes(VELGEN.find(x => x.label === a.velgen)?.id || 'overig')) r.push(`velgen ${a.velgen}`);
  if (jaar && (occ ? jaar < Number(inst.occJaarVan || 0) || jaar > Number(inst.occJaarTot || 9999) : jaar < Number(inst.minJaar || 0))) r.push(`bouwjaar ${jaar}`);
  if (occ && Number(inst.occMaxKm) > 0 && Number(a.km) > Number(inst.occMaxKm)) r.push(`${getal(a.km)} km`);
  if (inst.trekhaak && a.trekhaak === false) r.push('geen trekhaak');
  if (occ && a.voorwaarde && !gekozenVoorwaarden(inst).includes(VOORWAARDEN.find(x => x.label === a.voorwaarde)?.id)) r.push(a.voorwaarde.toLowerCase());
  return r;
}
const voorkeur = a => !nietVoorkeur(a).length;

function filterFuncties(nu, zonder) {
  const f = [];
  if (F.voorkeur && zonder !== 'voorkeur') f.push(voorkeur);
  if (F.aandrijving && zonder !== 'aandrijving') f.push(a => (F.aandrijving === 'awd') === isAwd(a));
  if (F.soort && zonder !== 'soort') f.push(a => a.soort === F.soort);
  if (F.periode && zonder !== 'periode') f.push(a => a.eerst > 0 && nu - a.eerst < F.periode * DAG);
  if (F.uitvoeringen.length && zonder !== 'uitvoeringen') f.push(a => F.uitvoeringen.includes(a.uitvoering));
  if (F.kleuren.length && zonder !== 'kleuren') f.push(a => F.kleuren.includes(a.kleur));
  return a => f.every(x => x(a));
}

function seg(naam, opties) {
  const s = el('div', { className: 'seg' });
  for (const [w, l] of opties) s.append(el('button', { className: String(F[naam]) === String(w) ? 'aan' : '', textContent: l, onclick: () => { F[naam] = w; bewaar(); toon(); } }));
  return s;
}
// keuzeknoppen met aantallen; de aantallen houden rekening met de andere filters
function chips(naam, alle, nu) {
  const veld = naam === 'kleuren' ? 'kleur' : 'uitvoering';
  const pas = filterFuncties(nu, naam), telling = new Map();
  for (const a of alle) if (pas(a)) telling.set(a[veld], (telling.get(a[veld]) || 0) + 1);
  const waarden = [...new Set(alle.map(a => a[veld]))].sort((x, y) => (telling.get(y) || 0) - (telling.get(x) || 0) || x.localeCompare(y));
  const g = el('div', { className: 'fgroep' });
  for (const w of waarden) {
    const aan = F[naam].includes(w);
    g.append(el('button', { className: 'chip' + (aan ? ' aan' : ''), title: aan ? 'Klik om weg te halen' : 'Klik om alleen deze te tonen (meerdere mogelijk)',
      onclick: () => { F[naam] = aan ? F[naam].filter(x => x !== w) : [...F[naam], w]; bewaar(); toon(); } },
      naam === 'kleuren' ? swatch(w) : null, w, el('span', { className: 'n', textContent: telling.get(w) || 0 })));
  }
  return g;
}

function toonFilters(alle, nu) {
  const f = $('filters'); f.textContent = '';
  const actief = F.voorkeur || F.aandrijving || F.soort || F.periode || F.uitvoeringen.length || F.kleuren.length;
  const vk = el('button', { className: 'chip voorkeur' + (F.voorkeur ? ' aan' : ''), title: 'Alleen auto\'s die aan al je instellingen in de popup voldoen (uitvoering, kleur, interieur, velgen, bouwjaar, km-stand, trekhaak, voorwaarde)',
    onclick: () => { F.voorkeur = !F.voorkeur; bewaar(); toon(); } }, '★ Mijn voorkeur', el('span', { className: 'n', textContent: alle.filter(voorkeur).length }));
  f.append(
    el('div', { className: 'frij' },
      el('div', { className: 'fgroep' }, vk),
      el('div', { className: 'fgroep' }, el('span', { className: 'flabel', textContent: 'Aandrijving' }), seg('aandrijving', [['', 'Alle'], ['awd', 'AWD'], ['rwd', 'RWD']])),
      el('div', { className: 'fgroep' }, el('span', { className: 'flabel', textContent: 'Soort' }), seg('soort', [['', 'Alle'], ['new', 'Nieuw'], ['used', 'Occasion']])),
      el('div', { className: 'fgroep' }, el('span', { className: 'flabel', textContent: 'Binnen' }), seg('periode', [[0, 'Altijd'], [7, '7 dagen'], [30, '30 dagen'], [90, '90 dagen']])),
      actief ? el('button', { className: 'wis', textContent: 'Alle filters wissen', onclick: () => { F = { ...STANDAARD_F, status: F.status }; bewaar(); toon(); } }) : null),
    el('div', { className: 'frij' }, el('span', { className: 'flabel', textContent: 'Uitvoering' }), chips('uitvoeringen', alle, nu)),
    el('div', { className: 'frij' }, el('span', { className: 'flabel', textContent: 'Kleur' }), chips('kleuren', alle, nu)));
}

const tegel = (w, l, s, accent) => el('div', { className: 'kaart tegel', style: `--accent:${accent}` },
  el('div', { className: 'w', textContent: w }), el('div', { className: 'l', textContent: l }), s ? el('div', { className: 's', textContent: s }) : null);

// ---------- grafiek: aanbod per dag ----------
function toonPerDag(lijst, wegOp, nu) {
  const doos = $('perDag'); doos.textContent = '';
  if (!lijst.length) { doos.append(el('div', { className: 'leeg', textContent: 'Geen auto\'s in deze selectie.' })); return; }
  const metStart = lijst.filter(a => a.eerst > 0);
  const vandaag = new Date(nu); vandaag.setHours(0, 0, 0, 0);
  const vroegst = metStart.length ? Math.min(...metStart.map(a => a.eerst)) : nu;
  const n = Math.max(7, Math.min(21, Math.ceil((vandaag - vroegst) / DAG) + 1));
  const dagen = [...Array(n)].map((_, i) => { const d = new Date(vandaag); d.setDate(d.getDate() - (n - 1 - i)); return d.getTime(); });
  const data = dagen.map(d => {
    const eind = Math.min(d + DAG, nu);
    return { d, in: metStart.filter(a => a.eerst >= d && a.eerst < d + DAG).length, uit: lijst.filter(a => { const w = wegOp(a); return w && w >= d && w < d + DAG; }).length,
      online: lijst.filter(a => (a.eerst || 0) < eind && (!wegOp(a) || wegOp(a) >= eind)).length };
  });
  const B = 720, H = 220, L = 30, R = 8, T = 10, O = 34, bw = (B - L - R) / n;
  const ySchaal = Math.max(1, ...data.map(x => Math.max(x.in, x.uit, x.online)));
  const y = v => T + (H - T - O) * (1 - v / ySchaal);
  const s = svg('svg', { viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': 'Aanbod per dag' });
  for (let i = 0; i <= 4; i++) { const v = Math.round(ySchaal * i / 4), yy = y(v);
    s.append(svg('line', { x1: L, x2: B - R, y1: yy, y2: yy, stroke: 'var(--lijn2)' }), svg('text', { x: L - 6, y: yy + 4, 'text-anchor': 'end' }, v)); }
  data.forEach((x, i) => {
    const x0 = L + i * bw, w = Math.max(3, bw / 2 - 3);
    const g = svg('g');
    g.append(svg('title', {}, `${dagKort(x.d)}\nbinnengekomen: ${x.in}\nvan de site: ${x.uit}\nonline aan einde van de dag: ${x.online}`));
    g.append(svg('rect', { x: x0 + 2, y: T, width: bw - 4, height: H - T - O, fill: 'transparent' }));
    if (x.in) g.append(svg('rect', { x: x0 + bw / 2 - w - 1, y: y(x.in), width: w, height: y(0) - y(x.in), rx: 2, fill: 'var(--groen)' }));
    if (x.uit) g.append(svg('rect', { x: x0 + bw / 2 + 1, y: y(x.uit), width: w, height: y(0) - y(x.uit), rx: 2, fill: 'var(--rood)' }));
    s.append(g);
    if (n <= 10 || i % 2 === (n - 1) % 2) {
      const t = new Date(x.d);
      s.append(svg('text', { x: x0 + bw / 2, y: H - O + 16, 'text-anchor': 'middle' }, t.toLocaleDateString('nl-NL', { weekday: 'short' })),
               svg('text', { x: x0 + bw / 2, y: H - O + 29, 'text-anchor': 'middle' }, `${t.getDate()}-${t.getMonth() + 1}`));
    }
  });
  const pad = data.map((x, i) => `${i ? 'L' : 'M'}${(L + i * bw + bw / 2).toFixed(1)},${y(x.online).toFixed(1)}`).join(' ');
  s.append(svg('path', { d: pad, fill: 'none', stroke: 'var(--tekst)', 'stroke-width': 2, 'stroke-linejoin': 'round', 'pointer-events': 'none' }));
  data.forEach((x, i) => s.append(svg('circle', { cx: L + i * bw + bw / 2, cy: y(x.online), r: 2.6, fill: 'var(--kaart)', stroke: 'var(--tekst)', 'stroke-width': 1.5, 'pointer-events': 'none' })));
  doos.append(s);
}

// ---------- grafiek: verdeling tijd online ----------
const EMMERS = [[0, UUR, '< 1 uur'], [UUR, 6 * UUR, '1–6 uur'], [6 * UUR, DAG, '6–24 uur'], [DAG, 3 * DAG, '1–3 dagen'], [3 * DAG, 7 * DAG, '3–7 dagen'], [7 * DAG, 30 * DAG, '1–4 weken'], [30 * DAG, Infinity, '> 4 weken']];
function toonVerdeling(duren) {
  const doos = $('verdeling'); doos.textContent = '';
  if (!duren.length) { doos.append(el('div', { className: 'leeg', textContent: 'Nog geen verdwenen auto\'s in deze selectie.' })); return; }
  const telling = EMMERS.map(([v, t, l]) => ({ l, n: duren.filter(d => d >= v && d < t).length }));
  const max = Math.max(...telling.map(x => x.n));
  const B = 440, rij = 28, L = 88, H = telling.length * rij + 8, breed = B - L - 80;
  const s = svg('svg', { viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': 'Verdeling tijd online' });
  telling.forEach((x, i) => {
    const yy = 4 + i * rij, w = max ? breed * x.n / max : 0;
    s.append(svg('text', { x: L - 10, y: yy + 16, 'text-anchor': 'end' }, x.l));
    s.append(svg('rect', { x: L, y: yy + 4, width: breed, height: 16, rx: 4, fill: 'var(--lijn2)' }));
    if (x.n) s.append(svg('rect', { x: L, y: yy + 4, width: Math.max(4, w), height: 16, rx: 4, fill: 'var(--rood)', opacity: .85 }));
    if (x.n) s.append(svg('text', { x: L + Math.max(4, w) + 8, y: yy + 16, style: 'fill:var(--tekst);font-weight:600' }, `${x.n} · ${pct(x.n, duren.length)}`));
  });
  doos.append(s, el('div', { className: 'uitleg', textContent: `${duren.length} verdwenen auto's · mediaan ${duur(mediaan(duren))} online` }));
}

// ---------- tabel per groep ----------
function maakTabel(doos, kolommen, rijen, opSorteren) {
  doos.textContent = '';
  if (!rijen.length) { doos.append(el('div', { className: 'leeg', textContent: 'Geen gegevens in deze selectie.' })); return; }
  const t = el('table'), kop = t.createTHead().insertRow();
  for (const k of kolommen)
    kop.append(el('th', { className: k.num ? 'num' : '', title: k.uitleg || '', textContent: k.kop + (sorteer.kol === k.id ? (sorteer.richting > 0 ? ' ▲' : ' ▼') : ''), onclick: () => opSorteren(k.id) }));
  const body = t.createTBody();
  for (const r of rijen) {
    const tr = body.insertRow();
    for (const k of kolommen) { const td = tr.insertCell(); if (k.num) td.className = 'num'; const w = k.tekst(r); if (w instanceof Node) td.append(w); else td.textContent = w ?? ''; }
  }
  doos.append(t);
}
const pctBalk = (p, n) => p == null ? '–' : el('span', { className: 'pct' }, `${Math.round(100 * p)}%`,
  el('span', { className: 'bak' }, el('i', { style: `width:${Math.round(100 * p)}%` })), el('span', { className: 'uitleg', textContent: `van ${n}` }));

function toonAnalyse(set, wegOp, nu, binnen) {
  const g = $('groep').value, groepen = new Map();
  for (const a of set) { const k = kenmerk[g](a); if (!groepen.has(k)) groepen.set(k, []); groepen.get(k).push(a); }
  const maxMed = Math.max(1, ...[...groepen.values()].map(l => mediaan(l.filter(a => a.verdwenen).map(a => a.verdwenen - a.eerst)) || 0));
  const rijen = [...groepen].map(([naam, l]) => {
    const w = l.filter(a => a.verdwenen), d = w.map(a => a.verdwenen - a.eerst), on = l.filter(a => !wegOp(a));
    const [w24, n24] = binnen(l, DAG), [w7, n7] = binnen(l, 7 * DAG);
    const dalers = l.filter(a => a.prijzen.at(-1)[1] < a.prijzen[0][1]);
    return { naam, aantal: l.length, weg: w.length, online: on.length, netWeg: l.filter(a => a.wegNu).length, mediaan: mediaan(d), snelst: d.length ? Math.min(...d) : null,
      langstOnline: on.some(a => a.eerst) ? Math.max(...on.filter(a => a.eerst).map(a => nu - a.eerst)) : null, p24: n24 ? w24 / n24 : null, n24, p7: n7 ? w7 / n7 : null, n7,
      daling: dalers.length, gemDaling: dalers.length ? dalers.reduce((s, a) => s + a.prijzen[0][1] - a.prijzen.at(-1)[1], 0) / dalers.length : null };
  });
  const sv = r => sorteer.kol === 'naam' ? (volgorde[g] ? volgorde[g](r.naam) : r.naam) : r[sorteer.kol];
  rijen.sort((x, y) => { const a = sv(x), b = sv(y); if (a == null) return 1; if (b == null) return -1; return (typeof a === 'number' ? a - b : String(a).localeCompare(b, 'nl', { numeric: true })) * sorteer.richting; });
  const balk = r => el('span', {}, duur(r.mediaan), r.mediaan != null ? el('span', { className: 'balkje', style: `width:${Math.round(80 * r.mediaan / maxMed)}px` }) : null);
  maakTabel($('analyse'), [
    { id: 'naam', kop: $('groep').selectedOptions[0].textContent, tekst: r => g === 'kleur' ? el('span', { style: 'display:inline-flex;gap:8px;align-items:center' }, swatch(r.naam), r.naam) : r.naam },
    { id: 'aantal', kop: 'Aantal', num: 1, tekst: r => r.aantal },
    { id: 'online', kop: 'Nu online', num: 1, tekst: r => r.online },
    { id: 'netWeg', kop: 'Net weg', num: 1, tekst: r => r.netWeg || '–', uitleg: 'Minder dan 6 uur geleden van de site; telt nog niet mee in de tijden' },
    { id: 'weg', kop: 'Verdwenen', num: 1, tekst: r => r.weg, uitleg: 'Minstens 6 uur niet meer op de site' },
    { id: 'mediaan', kop: 'Mediaan tijd online', tekst: balk, uitleg: 'Van de verdwenen auto\'s: hoe lang ze online stonden. De helft was sneller weg, de helft langzamer' },
    { id: 'snelst', kop: 'Snelst weg na', num: 1, tekst: r => duur(r.snelst), uitleg: 'Kortste tijd online van de verdwenen auto\'s' },
    { id: 'p24', kop: 'Binnen 24 u weg', tekst: r => pctBalk(r.p24, r.n24), uitleg: 'Telt alleen auto\'s die al minstens 24 uur geleden binnenkwamen' },
    { id: 'p7', kop: 'Binnen 7 d weg', tekst: r => pctBalk(r.p7, r.n7), uitleg: 'Telt alleen auto\'s die al minstens 7 dagen geleden binnenkwamen' },
    { id: 'langstOnline', kop: 'Langst nu online', num: 1, tekst: r => duur(r.langstOnline), uitleg: 'Hoe lang de oudste auto die nu nog online staat er al staat' },
    { id: 'daling', kop: 'Prijs verlaagd', num: 1, tekst: r => r.daling ? `${r.daling}× (gem. € ${getal(Math.round(r.gemDaling))})` : '–' },
  ], rijen, kol => { sorteer = sorteer.kol === kol ? { kol, richting: -sorteer.richting } : { kol, richting: 1 }; toon(); });
}

// ---------- tijdlijn per auto ----------
function toonTijdlijn(lijst, wegOp, nu) {
  const doos = $('tijdlijn'); doos.textContent = '';
  const st = a => a.verdwenen ? 'verdwenen' : a.wegNu ? 'weg' : 'online';
  doos.append(el('div', { className: 'frij', style: 'margin-bottom:10px' },
    el('div', { className: 'fgroep' }, el('span', { className: 'flabel', textContent: 'Status' }),
      seg('status', [['', `Alle (${lijst.length})`], ['online', `Online (${lijst.filter(a => st(a) === 'online').length})`], ['weg', `Van de site (${lijst.filter(a => st(a) !== 'online').length})`]])),
    el('div', { className: 'fgroep' }, el('span', { className: 'flabel', textContent: 'Tijdlijn' }), seg('venster', [[1, '24 uur'], [3, '3 dagen'], [14, '14 dagen']]))));
  const rijen = lijst.filter(a => !F.status || (F.status === 'online' ? st(a) === 'online' : st(a) !== 'online'));
  if (!rijen.length) { doos.append(el('div', { className: 'leeg', textContent: 'Geen auto\'s in deze selectie.' })); return; }
  // nieuwste gebeurtenis eerst: net binnengekomen of net weg
  rijen.sort((a, b) => Math.max(wegOp(b) || 0, b.eerst) - Math.max(wegOp(a) || 0, a.eerst));
  const dagenV = [1, 3, 14].includes(Number(F.venster)) ? Number(F.venster) : 3;
  const VENSTER = dagenV * DAG, begin = nu - VENSTER;
  const vakken = dagenV === 1 ? 24 : dagenV === 3 ? 12 : 14;            // rasterlijnen: per uur, per 6 uur, per dag
  const asLabels = dagenV === 1 ? ['24 uur geleden', '12 uur', 'nu'] : dagenV === 3 ? ['3 dagen geleden', '2 d', '1 d', 'nu'] : ['14 dagen geleden', '7 d', 'nu'];
  const x = t => Math.max(0, Math.min(100, 100 * (t - begin) / VENSTER));
  doos.append(el('div', { className: 'as' }, el('span'), el('span', { textContent: 'Auto' }),
    el('span', { className: 'dagen' }, ...asLabels.map(t => el('span', { textContent: t }))),
    el('span', { textContent: 'Status · tijd online' }), el('span', { textContent: 'Prijs', style: 'text-align:right' })));
  for (const a of rijen.slice(0, toonAantal)) {
    const s = st(a), tot = wegOp(a) || nu, start = a.eerst || 0, occ = a.soort === 'used';
    const niet = nietVoorkeur(a);
    const t1 = el('div', { className: 't1', title: niet.length ? `Geen voorkeur: ${niet.join(', ')}` : 'Past bij al je instellingen' }, a.uitvoering, isAwd(a) ? el('span', { className: 'badge awd', textContent: 'AWD' }) : null,
      !niet.length ? el('span', { className: 'badge vk', textContent: '★ voorkeur' }) : null);
    const extra = [occ ? 'Occasion' : isDemo(a.soort, a.km) ? 'Demo' : 'Nieuw', a.kleur, a.interieur ? `interieur ${a.interieur.toLowerCase()}` : '', a.jaar, toonKm(a.soort, a.km) ? `${getal(a.km)} km` : '', occ ? a.voorwaarde : '', a.plaats].filter(Boolean).join(' · ');
    const baan = el('div', { className: 'baan', style: `background-size: calc(100% / ${vakken}) 100%, auto` });
    if (tot > begin) {
      const l = x(start), r = x(tot);
      baan.append(el('div', { className: `stuk ${s}${start < begin ? ' voor' : ''}`, style: `left:${l}%;width:${Math.max(0, r - l)}%`,
        title: `${start ? 'binnen ' + datum(start) : 'stond er al'} → ${s === 'online' ? 'nu nog online' : 'laatst gezien ' + datum(tot)}` }));
    } else baan.append(el('span', { className: 'uitleg', style: 'position:absolute;left:4px;top:3px', textContent: `weg sinds ${datum(tot)}` }));
    // tijd online + (bij weg/verdwenen) sinds wanneer weg, zodat duidelijk is wat de tijd betekent
    const online = !start ? 'begin onbekend' : tot - start < 60e3 ? '1× gezien' : (s === 'online' ? 'al ' : 'stond ') + duur(tot - start) + ' online';
    const wegTekst = s === 'online' ? '' : `weg sinds ${new Date(tot).toDateString() === new Date(nu).toDateString() ? klokTijd(tot) : datum(tot)}` + (s === 'weg' ? ` (${duur(nu - tot)})` : '');
    const uitlegStatus = `${start ? 'Binnengekomen ' + datum(start) : 'Stond er al toen de geschiedenis begon'}\n${s === 'online' ? 'Nu nog online' : 'Laatst gezien ' + datum(tot)}`
      + { online: '', weg: '\nNet weg: nog geen 6 uur van de site. Komt hij niet terug, dan heet hij daarna "Verdwenen".', verdwenen: '\nVerdwenen: minstens 6 uur niet meer op de site.' }[s];
    const p0 = a.prijzen[0][1], p1 = a.prijzen.at(-1)[1];
    const link = el('a', { className: 'ga', href: linkVan({ VIN: a.vin }, a.soort), target: '_blank', rel: 'noopener', title: a.vin ? 'Advertentie ' + a.vin : 'Voorraad op tesla.com' });
    link.innerHTML = ICOON_LINK;
    doos.append(el('div', { className: 'auto' }, link,
      el('div', { className: 'naam' }, swatch(a.kleur), el('div', { style: 'min-width:0' }, t1, el('div', { className: 't2', textContent: extra, title: extra }))),
      baan,
      el('div', { title: uitlegStatus }, el('span', { className: `status ${s}`, textContent: { online: 'Online', weg: 'Net weg', verdwenen: 'Verdwenen' }[s] }), el('div', { className: 'duur', textContent: online }), wegTekst ? el('div', { className: 'duur', textContent: wegTekst }) : null),
      el('div', { className: 'prijs' }, `€ ${getal(p1)}`, p1 !== p0 ? el('span', { className: 'oud', textContent: `${p1 < p0 ? '▼' : '▲'} was € ${getal(p0)}` }) : null)));
  }
  if (rijen.length > toonAantal) doos.append(el('button', { className: 'knop tweede meer', textContent: `Toon meer (nog ${rijen.length - toonAantal})`, onclick: () => { toonAantal += 100; toon(); } }));
}

// ---------- alles ----------
async function toon() {
  const [{ geschiedenis = {}, bekend = {} }, { instellingen: i }] = await Promise.all([chrome.storage.local.get(['geschiedenis', 'bekend']), chrome.storage.sync.get('instellingen')]);
  inst = { ...STANDAARD, ...(i || {}) };
  const nu = Date.now();
  // laatst gezien en "nu weg" komen uit bekend (die wordt bij elke check bijgewerkt)
  const alle = Object.entries(geschiedenis).map(([k, a]) => ({ ...a, laatst: bekend[k]?.laatst, wegNu: !a.verdwenen && bekend[k]?.weg > 0 }));
  const wegOp = a => a.verdwenen || (a.wegNu ? a.laatst : 0);       // bevestigd of (nog) niet bevestigd weg
  const metStart = alle.filter(a => a.eerst > 0);
  $('samenvatting').textContent = alle.length
    ? `${alle.length} auto's gevolgd${metStart.length ? ` sinds ${new Date(Math.min(...metStart.map(a => a.eerst))).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' })}` : ''} · `
      + `${alle.filter(a => !wegOp(a)).length} nu online · ${alle.filter(a => a.wegNu).length} net weg · ${alle.filter(a => a.verdwenen).length} verdwenen`
    : 'Nog geen geschiedenis. Die wordt vanaf nu bij elke check opgebouwd.';

  toonFilters(alle, nu);
  const lijst = alle.filter(filterFuncties(nu));
  const set = lijst.filter(a => a.eerst > 0);       // voor de tijden moet het begin bekend zijn
  const weg = set.filter(a => a.verdwenen), duren = weg.map(a => a.verdwenen - a.eerst);
  // "binnen X weg": alleen over auto's die al minstens X geleden binnenkwamen (weg of niet)
  const binnen = (l, ms) => { const n = l.filter(a => nu - a.eerst >= ms); return [n.filter(a => a.verdwenen && a.verdwenen - a.eerst < ms).length, n.length]; };
  const [b1, n1] = binnen(set, DAG), [b7, n7] = binnen(set, 7 * DAG);
  $('tegels').textContent = '';
  $('tegels').append(
    tegel(lijst.length, 'auto\'s in deze selectie', `${set.filter(a => nu - a.eerst < DAG).length} binnengekomen in de laatste 24 uur`, 'var(--blauw)'),
    tegel(lijst.filter(a => !wegOp(a)).length, 'nu online', `${lijst.filter(a => a.wegNu).length} net weg (minder dan 6 uur geleden)`, 'var(--groen)'),
    tegel(weg.length, 'van de site verdwenen', duren.length ? `snelste na ${duur(Math.min(...duren))}` : '', 'var(--rood)'),
    tegel(duur(mediaan(duren)), 'mediaan tijd online', 'van verdwenen auto\'s', 'var(--tekst)'),
    tegel(pct(b1, n1), 'binnen 24 uur weg', n1 ? `${b1} van ${n1} auto's` : 'nog te weinig gegevens', 'var(--oranje)'),
    tegel(pct(b7, n7), 'binnen 7 dagen weg', n7 ? `${b7} van ${n7} auto's` : 'nog te weinig gegevens', 'var(--oranje)'));

  toonPerDag(lijst, wegOp, nu);
  toonVerdeling(duren);
  toonAnalyse(set, wegOp, nu, binnen);
  toonTijdlijn(lijst, wegOp, nu);
}

$('groep').onchange = () => { sorteer = { kol: 'mediaan', richting: 1 }; toon(); };
chrome.storage.onChanged.addListener((w, gebied) => { if ((gebied === 'local' && (w.geschiedenis || w.bekend)) || (gebied === 'sync' && w.instellingen)) toon(); });
toon();
