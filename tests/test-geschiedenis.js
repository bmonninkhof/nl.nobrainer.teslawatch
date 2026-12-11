// Geschiedenis: binnenkomst, verdwijnen, terugkomen, prijswijzigingen (v5.0)
const fs = require('fs'), path = require('path');
const { maak, auto, eis, klaar } = require('./nep-chrome');
const INST = { interieur: ['zwart'], kleuren: ['quicksilver'], uitvoeringen: ['LRAWD'], minJaar: 2026, occJaarVan: 2026, occJaarTot: 2035, stilNacht: false, topic: 'test-topic', zoekNieuw: true, zoekOccasion: true, intervalVan: 1, intervalTot: 7 };
const MIN = 60e3, UUR = 60 * MIN;
const A = auto({ vin: 'XP7YGCEK0TB00000A', kleur: 'Quicksilver' }), B = auto({ vin: 'XP7YGCEK0TB00000B', kleur: 'Marine Blue', verf: 'BLUE', km: 30000, prijs: 50000 });
const C = auto({ vin: 'XP7YGCEK0TB00000C', kleur: 'Pearl White', verf: 'WHITE', km: 5000, prijs: 58000 });

(async () => {
  const t = maak(INST, { used: [A] });
  const stap = async (ms, n = 1) => { for (let i = 0; i < n; i++) { t.w.klok += ms; await t.check(false); } };
  await t.check(false);
  let g = t.local.geschiedenis;
  eis('1 eerste check: A in geschiedenis als "stond er al"', g && g[A.VIN] && g[A.VIN].eerst === 0);
  t.w.used.push({ ...B }); await stap(5 * MIN);
  const bBinnen = t.w.klok;
  g = t.local.geschiedenis;
  eis('2 B komt binnen met tijdstip en eigenschappen', g[B.VIN].eerst === bBinnen && g[B.VIN].kleur === 'Marine Blue' && g[B.VIN].km === 30000);
  // B gaat na 3 uur in prijs omlaag
  await stap(30 * MIN, 6); t.w.used.find(c => c.VIN === B.VIN).TotalPrice = 48500; await stap(5 * MIN);
  eis('3 prijsdaling vastgelegd', t.local.geschiedenis[B.VIN].prijzen.map(p => p[1]).join() === '50000,48500');
  // B verdwijnt; Tesla laat hem 2 checks kort weg (verspringen) → nog niet verdwenen
  const bLaatst = t.w.klok;
  t.w.used = t.w.used.filter(c => c.VIN !== B.VIN); await stap(4 * MIN, 2);
  eis('4 kort weg (2 checks): nog niet als verdwenen gemarkeerd', !t.local.geschiedenis[B.VIN].verdwenen);
  await stap(30 * MIN, 14);
  const h = t.local.geschiedenis[B.VIN];
  eis('5 na >6 uur en 12 checks: verdwenen, met laatste moment van zien', h.verdwenen === bLaatst, `online ${((h.verdwenen - h.eerst) / UUR).toFixed(2)} uur`);
  // C komt binnen en is na 40 min alweer weg
  t.w.used.push({ ...C }); await stap(5 * MIN); const cBinnen = t.w.klok; await stap(5 * MIN, 8); const cLaatst = t.w.klok;
  t.w.used = t.w.used.filter(c => c.VIN !== C.VIN); await stap(35 * MIN, 14);
  eis('6 snelle verkoop: C 40 min online', t.local.geschiedenis[C.VIN].verdwenen - cBinnen === 40 * MIN && t.local.geschiedenis[C.VIN].verdwenen === cLaatst);
  // B komt terug
  t.w.used.push({ ...B, TotalPrice: 48500 }); await stap(5 * MIN);
  eis('7 B terug: niet meer verdwenen, teller terug = 1', !t.local.geschiedenis[B.VIN].verdwenen && t.local.geschiedenis[B.VIN].terug === 1);
  eis('8 A (stond er al) nooit verdwenen', !t.local.geschiedenis[A.VIN].verdwenen);
  klaar();
})();
