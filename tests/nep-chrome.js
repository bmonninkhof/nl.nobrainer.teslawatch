// Draait background.js in Node met een nagebootste Chrome, Tesla-API en ntfy.
// Gebruik: const t = maak(instellingen, { used: [...], new: [...] }); await t.check(false);
const fs = require('fs'), path = require('path'), vm = require('vm');
const E = path.join(__dirname, '..', 'extensie') + '/';

function auto({ vin, jaar = 2026, trim = 'PRAWD', naam = 'Premium Long Range All-Wheel Drive', kleur = 'Quicksilver', verf = 'SILVER', km = 10000, prijs = 54000, trekhaak = true, wiel = 'NINETEEN', historie = 'CLEAN' }) {
  return { VIN: vin, Year: jaar, TotalPrice: prijs, PAINT: [verf], TRIM: [trim], TrimName: naam, INTERIOR: ['PREMIUM_BLACK'], WHEELS: [wiel], ADL_OPTS: trekhaak ? ['TOWING'] : null,
    VehicleHistory: historie, DamageDisclosure: false, Odometer: km, OdometerType: 'Km', MetroName: 'Tilburg',
    OptionCodeData: [{ group: 'PAINT', name: kleur }, { group: 'INTERIOR', name: 'Volledig zwart premium interieur' }, { group: 'WHEELS', name: 'velgen' }, ...(trekhaak ? [{ group: 'TOWING', name: 'Trekhaak' }] : [])] };
}

function maak(inst, voorraad, { klok = Date.parse('2026-11-10T20:00:00') } = {}) {
  const w = { used: (voorraad.used || []).map(c => ({ ...c })), new: (voorraad.new || []).map(c => ({ ...c })), klok };
  const local = {}, sessie = {}, pushes = [], verzoeken = [], blok = { aan: false }, badge = {}, alarm = { log: [], huidig: null };
  const chrome = {
    storage: { session: { get: async k => ({ [k]: sessie[k] }), set: async o => Object.assign(sessie, o), remove: async k => { delete sessie[k]; } },
      sync: { get: async k => ({ [k]: inst }) },
      local: { get: async ks => Object.fromEntries([].concat(ks).map(k => [k, local[k]])), set: async o => Object.assign(local, JSON.parse(JSON.stringify(o))), remove: async ks => { for (const k of [].concat(ks)) delete local[k]; } },
      onChanged: { addListener() {} } },
    alarms: { get: async () => alarm.huidig, create(n, o) { alarm.huidig = { name: n, ...o }; alarm.log.push(o); }, onAlarm: { addListener(f) { alarm.vuur = f; } } },
    runtime: { getPlatformInfo() {}, onInstalled: { addListener(f) { alarm.installeer = f; } }, onStartup: { addListener() {} }, onMessage: { addListener() {} } },
    action: { setBadgeText(o) { badge.tekst = o.text; }, setBadgeBackgroundColor(o) { badge.kleur = o.color; }, setTitle(o) { badge.titel = o.title; } },
    tabs: { query: async () => [], create: async () => ({ id: 1 }), get: async id => ({ id, status: 'complete' }), onUpdated: { addListener() {}, removeListener() {} }, remove: async () => {} },
    scripting: { executeScript: async ({ func, args }) => [{ result: blok.aan ? { fout: 'Tesla HTTP 403' } : await func(...args) }] },
  };
  const fetch = async (url, opt) => {
    if (url.startsWith('https://ntfy.sh/') && opt?.method === 'POST') { pushes.push(JSON.parse(opt.body)); return { ok: true }; }
    if (url.startsWith('https://ntfy.sh/')) return { text: async () => '' };
    verzoeken.push(url.slice(0, 40));
    if (blok.aan) return { ok: false, status: 403 };
    const q = JSON.parse(decodeURIComponent(url.split('query=')[1]));
    const alle = w[q.query.condition] || [];
    return { ok: true, json: async () => ({ results: alle.slice(q.offset, q.offset + 24), total_matches_found: String(alle.length) }) };
  };
  class Klok extends Date { constructor(...a) { a.length ? super(...a) : super(w.klok); } static now() { return w.klok; } }
  const ctx = { chrome, fetch, console, AbortController, setTimeout: (f, ms) => setTimeout(f, ms / 1000), clearTimeout, setInterval, clearInterval, Date: Klok, JSON, Number, String, Array, Object, Promise, Set, Math, encodeURIComponent };
  ctx.importScripts = f => vm.runInContext(fs.readFileSync(E + f, 'utf8'), ctx);
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(E + 'background.js', 'utf8'), ctx);
  return { w, local, pushes, verzoeken, blok, alarm, badge, check: f => vm.runInContext(`check(${f})`, ctx) };
}

let fouten = 0;
const eis = (naam, ok, extra = '') => { console.log((ok ? 'OK   ' : 'FOUT ') + naam, extra); if (!ok) fouten++; };
const klaar = () => { console.log(fouten ? `\n${fouten} FOUT(EN)` : '\nALLES OK'); process.exitCode = fouten ? 1 : 0; };
module.exports = { maak, auto, eis, klaar };
