const $ = id => document.getElementById(id);
const UUR = 3600e3, DAG = 24 * UUR;
const mk = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); for (const k of kids) if (k != null) e.append(k); return e; };
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, tekst) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (tekst != null) e.textContent = tekst; return e; };
const klok = t => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const dagStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
function dagNaam(t) {
  const v = dagStart(Date.now()), d = dagStart(t);
  if (d === v) return 'Vandaag';
  if (d === v - DAG) return 'Gisteren';
  return new Date(t).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' });
}
function geleden(ms) {
  const m = Math.round(ms / 60e3);
  if (m < 60) return `${Math.max(1, m)} min geleden`;
  if (m < 48 * 60) return `${Math.round(m / 60)} uur geleden`;
  return `${Math.round(m / 1440)} dagen geleden`;
}

// Soort melding, afgeleid van de titel (werkt ook voor meldingen van vóór het logboek)
const SOORTEN = {
  nieuw:   { naam: 'Nieuwe auto',      pil: 'ja',        kleur: 'var(--groen)' },
  bijna:   { naam: 'Bijna-treffer',    pil: 'bijna',     kleur: 'var(--oranje)' },
  terug:   { naam: 'Weer beschikbaar', pil: 'online',    kleur: '#0ea5a4' },
  prijs:   { naam: 'Prijsverlaging',   pil: 'blauw',     kleur: 'var(--blauw)' },
  weg:     { naam: 'Verdwenen',        pil: 'verdwenen', kleur: 'var(--rood)' },
  systeem: { naam: 'Systeem',          pil: 'grijs',     kleur: 'var(--zacht)' },
  aanbod:  { naam: 'Aanbodwijziging',  pil: 'grijs',     kleur: '#64748b' },
  dag:     { naam: 'Dagoverzicht',     pil: 'blauw',     kleur: '#0891b2' },
  cloud:   { naam: 'Cloud-routine',    pil: 'grijs',     kleur: '#8b5cf6' },
};
const AUTO = ['nieuw', 'bijna', 'terug', 'prijs'];
function soortVan(titel = '') {
  if (/^Verdwenen:/.test(titel)) return 'weg';
  if (/^Tesla-alarm:/.test(titel)) return 'systeem';
  if (/^Aanbod gewijzigd/.test(titel)) return 'aanbod';
  if (/^Dagoverzicht/.test(titel)) return 'dag';
  if (/voorraad gewijzigd/i.test(titel)) return 'cloud';
  if (/^Prijsverlaging/.test(titel)) return 'prijs';
  if (/^Weer beschikbaar/.test(titel)) return 'terug';
  if (/Bijna-treffer/.test(titel)) return 'bijna';
  return 'nieuw';
}

const PERIODES = [['24u', '24 uur', DAG], ['7d', '7 dagen', 7 * DAG], ['30d', '30 dagen', 30 * DAG], ['alles', 'Alles', Infinity]];
const OPSLAG = 'meldingenFilters';
let F = { soort: 'alle', periode: '7d', zoek: '' };
try { F = { ...F, ...JSON.parse(localStorage.getItem(OPSLAG) || '{}') }; } catch (e) {}
const bewaar = () => { try { localStorage.setItem(OPSLAG, JSON.stringify(F)); } catch (e) {} };

let alle = [], toonAantal = 100;

// ntfy.sh bewaart berichten maar ongeveer 12 uur. Wat we daar vinden, bewaren we zelf ook (meldingenNtfy),
// zodat bv. de pushes van de cloud-routine ook later nog in de lijst staan.
async function haalNtfy(topic) {
  try {
    const r = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}/json?poll=1&since=48h`, { cache: 'no-store' });
    if (!r.ok) return null;
    return (await r.text()).split('\n').filter(Boolean).map(r => { try { return JSON.parse(r); } catch (e) { return null; } })
      .filter(m => m && m.event === 'message')
      .map(m => ({ id: m.id, t: m.time * 1000, titel: m.title || '', tekst: m.message || '', prio: m.priority, tags: m.tags, link: m.click || '', bron: 'ntfy' }));
  } catch (e) { return null; }
}

async function laad() {
  const [{ meldingen = [], meldingenNtfy = [] }, { instellingen: i }] = await Promise.all([chrome.storage.local.get(['meldingen', 'meldingenNtfy']), chrome.storage.sync.get('instellingen')]);
  const inst = { ...STANDAARD, ...(i || {}) };
  samenvoegen(meldingen, meldingenNtfy);
  toon();
  const vers = await haalNtfy(inst.topic);
  if (vers) {
    const opgeslagen = new Map(meldingenNtfy.map(m => [m.id, m]));
    for (const m of vers) opgeslagen.set(m.id, m);
    const ntfy = [...opgeslagen.values()].sort((a, b) => a.t - b.t).slice(-1000);
    await chrome.storage.local.set({ meldingenNtfy: ntfy });
    samenvoegen(meldingen, ntfy);
    toon();
  }
  $('samenvatting').textContent = `Topic ${inst.topic}` + (vers ? ` · ntfy bijgewerkt om ${klok(Date.now())}` : ' · ntfy niet bereikbaar, alleen het eigen logboek');
}

// Eigen logboek + ntfy, zonder dubbelen (zelfde id, of zelfde titel binnen 2 minuten)
function samenvoegen(eigen, ntfy) {
  const ids = new Set(eigen.map(m => m.id).filter(Boolean));
  const extra = ntfy.filter(n => !ids.has(n.id) && !eigen.some(m => !m.id && m.titel === n.titel && Math.abs(m.t - n.t) < 2 * 60e3));
  alle = [...eigen.map(m => ({ ...m, bron: 'extensie' })), ...extra]
    .map(m => ({ ...m, soort: soortVan(m.titel), vin: (String(m.tekst).match(/VIN:\s*(\S+)/) || [])[1] || '' }))
    .sort((a, b) => b.t - a.t);
}

function inPeriode(m, nu) { const p = PERIODES.find(p => p[0] === F.periode) || PERIODES[1]; return nu - m.t < p[2]; }
function pastZoek(m) {
  const z = F.zoek.trim().toLowerCase();
  return !z || z.split(/\s+/).every(w => `${m.titel}\n${m.tekst}`.toLowerCase().includes(w));
}

function tegel(w, l, s, accent) {
  return mk('div', { className: 'kaart tegel', style: `--accent:${accent}` }, mk('div', { className: 'w', textContent: w }), mk('div', { className: 'l', textContent: l }), s ? mk('div', { className: 's', textContent: s }) : null);
}

function toonTegels(lijst, nu) {
  const n = s => lijst.filter(m => s.includes(m.soort)).length;
  const p = (PERIODES.find(p => p[0] === F.periode) || PERIODES[1])[1].toLowerCase();
  const laatsteAuto = alle.find(m => AUTO.includes(m.soort));
  $('tegels').replaceChildren(
    tegel(lijst.length, `meldingen (${p})`, `${n(['nieuw'])} nieuw · ${n(['bijna'])} bijna · ${n(['prijs'])} prijs`, 'var(--blauw)'),
    tegel(n(AUTO), 'over auto\'s binnen je filters', `${n(['terug'])} weer beschikbaar`, 'var(--groen)'),
    tegel(n(['weg']), 'verdwenen treffers', 'waarschijnlijk verkocht of gereserveerd', 'var(--rood)'),
    tegel(n(['systeem', 'cloud', 'aanbod', 'dag']), 'overige meldingen', `${n(['aanbod', 'dag'])} aanbod/dagoverzicht · ${n(['cloud'])} cloud · ${n(['systeem'])} systeem`, 'var(--zacht)'),
    tegel(laatsteAuto ? klok(laatsteAuto.t) : '–', 'laatste auto-melding', laatsteAuto ? `${dagNaam(laatsteAuto.t).toLowerCase()} · ${geleden(nu - laatsteAuto.t)}` : 'nog geen', 'var(--oranje)'));
}

// Gestapelde staafjes per dag over de laatste 14 dagen (alle soorten, los van de filters)
function toonPerDag(nu) {
  const dagen = 14, eind = dagStart(nu) + DAG, W = 700, H = 150, L = 26, B = 22, bw = (W - L) / dagen;
  const vakken = Array.from({ length: dagen }, (_, i) => ({ t: eind - (dagen - i) * DAG, per: {} }));
  for (const m of alle) {
    const i = Math.floor((m.t - (eind - dagen * DAG)) / DAG);
    if (i >= 0 && i < dagen) vakken[i].per[m.soort] = (vakken[i].per[m.soort] || 0) + 1;
  }
  const max = Math.max(4, ...vakken.map(v => Object.values(v.per).reduce((a, b) => a + b, 0)));
  const stap = Math.max(1, Math.ceil(max / 4));
  const y = v => H - B - (v / max) * (H - B - 8);
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Meldingen per dag' });
  for (let v = 0; v <= max; v += stap) {
    s.append(svg('line', { x1: L, x2: W, y1: y(v), y2: y(v), stroke: 'var(--lijn2)' }), svg('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, v));
  }
  vakken.forEach((v, i) => {
    let onder = 0;
    const x = L + i * bw + bw * 0.18, w = bw * 0.64;
    for (const k of Object.keys(SOORTEN)) {
      const n = v.per[k]; if (!n) continue;
      const r = svg('rect', { x, y: y(onder + n), width: w, height: y(onder) - y(onder + n), fill: SOORTEN[k].kleur, rx: 2 });
      r.append(svg('title', {}, `${new Date(v.t).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'numeric' })}: ${n}× ${SOORTEN[k].naam.toLowerCase()}`));
      s.append(r); onder += n;
    }
    if (i % 2 === (dagen - 1) % 2) s.append(svg('text', { x: x + w / 2, y: H - 6, 'text-anchor': 'middle' }, new Date(v.t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'numeric' })));
  });
  $('perDag').replaceChildren(s);
  const aanwezig = Object.keys(SOORTEN).filter(k => alle.some(m => m.soort === k));
  $('legenda').replaceChildren(...aanwezig.map(k => mk('span', {}, mk('i', { style: `background:${SOORTEN[k].kleur}` }), SOORTEN[k].naam.toLowerCase())));
}

function toonFilters(nu) {
  const basis = alle.filter(m => inPeriode(m, nu) && pastZoek(m));
  const knop = (waarde, tekst, n, sleutel) => {
    const b = mk('button', { type: 'button', className: F[sleutel] === waarde ? 'aan' : '' }, tekst, n != null ? mk('span', { className: 'n', textContent: n }) : null);
    b.onclick = () => { F[sleutel] = waarde; toonAantal = 100; bewaar(); toon(); };
    return b;
  };
  const soorten = Object.keys(SOORTEN).filter(k => alle.some(m => m.soort === k));
  $('soort').replaceChildren(knop('alle', 'Alle', basis.length, 'soort'), knop('auto', 'Auto\'s', basis.filter(m => AUTO.includes(m.soort)).length, 'soort'),
    ...soorten.map(k => knop(k, SOORTEN[k].naam, basis.filter(m => m.soort === k).length, 'soort')));
  $('periode').replaceChildren(...PERIODES.map(([k, t]) => knop(k, t, null, 'periode')));
  if (document.activeElement !== $('zoek')) $('zoek').value = F.zoek;
}

function regel(m) {
  const s = SOORTEN[m.soort];
  const link = m.link ? mk('a', { className: 'ga', href: m.link, target: '_blank', rel: 'noopener', title: m.vin ? 'Advertentie ' + m.vin : 'Openen op tesla.com', innerHTML: ICOON_LINK })
    : mk('span', { className: 'geenlink', textContent: '·' });
  const tekst = mk('div', { className: 'tekst', textContent: m.tekst, title: 'Klik om alles te zien' });
  tekst.onclick = () => tekst.classList.toggle('open');
  return mk('div', { className: 'melding ' + m.soort },
    link,
    mk('div', { className: 'tijd', textContent: klok(m.t), title: new Date(m.t).toLocaleString('nl-NL') }),
    mk('div', {}, mk('div', { className: 'titel' }, mk('span', { className: 'status ' + s.pil, textContent: s.naam }), mk('span', { textContent: m.titel.replace(/^(Tesla-alarm|Verdwenen|Weer beschikbaar):\s*/, '') })), tekst),
    mk('div', { className: 'rechts' }, m.gepauzeerd ? mk('span', { className: 'bron', textContent: 'niet verstuurd', title: 'Pushmeldingen stonden op pauze' }) : null, m.bron === 'ntfy' ? mk('span', { className: 'bron', textContent: 'ntfy', title: 'Gevonden op het ntfy-topic (niet in het logboek van de extensie)' }) : null,
      m.prio ? mk('span', { className: 'prio', textContent: `prio ${m.prio}` }) : null));
}

function toonLijst(nu) {
  const lijst = alle.filter(m => inPeriode(m, nu) && pastZoek(m) && (F.soort === 'alle' || (F.soort === 'auto' ? AUTO.includes(m.soort) : m.soort === F.soort)));
  $('tel').textContent = `${lijst.length} melding${lijst.length === 1 ? '' : 'en'}`;
  if (!lijst.length) { $('lijst').replaceChildren(mk('div', { className: 'leeg', textContent: alle.length ? 'Geen meldingen met deze filters.' : 'Nog geen meldingen gevonden.' })); return; }
  const delen = []; let vorige = null;
  for (const m of lijst.slice(0, toonAantal)) {
    const d = dagStart(m.t);
    if (d !== vorige) { delen.push(mk('div', { className: 'dag' }, mk('span', { textContent: dagNaam(m.t) }), mk('span', { textContent: `${lijst.filter(x => dagStart(x.t) === d).length}×` }))); vorige = d; }
    delen.push(regel(m));
  }
  if (lijst.length > toonAantal) {
    const b = mk('button', { className: 'knop tweede meer', textContent: `Toon meer (${lijst.length - toonAantal} over)` });
    b.onclick = () => { toonAantal += 200; toon(); };
    delen.push(b);
  }
  $('lijst').replaceChildren(...delen);
}

function toon() {
  const nu = Date.now();
  toonTegels(alle.filter(m => inPeriode(m, nu)), nu);
  toonPerDag(nu);
  toonFilters(nu);
  toonLijst(nu);
}

$('zoek').oninput = e => { F.zoek = e.target.value; toonAantal = 100; bewaar(); toon(); };
chrome.storage.onChanged.addListener(async (w, gebied) => {
  if (gebied === 'local' && w.meldingen) {
    const { meldingen = [], meldingenNtfy = [] } = await chrome.storage.local.get(['meldingen', 'meldingenNtfy']);
    samenvoegen(meldingen, meldingenNtfy); toon();
  }
});
laad();
