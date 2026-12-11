// De prijs is de actuele prijs na korting (InventoryPrice), zoals op tesla.com; omzetting zonder valse prijsdaling (v5.10)
const { maak, auto, eis, klaar } = require('./nep-chrome');
const INST = { interieur: ['zwart'], kleuren: ['quicksilver'], uitvoeringen: ['LRAWD'], minJaar: 2026, occJaarVan: 2026, occJaarTot: 2035, stilNacht: false, topic: 'test-topic', zoekNieuw: true, zoekOccasion: true, intervalVan: 5, intervalTot: 8, prijsdaling: true };
const MIN = 60e3;
(async () => {
  const A = { ...auto({ vin: 'XP7YAAAA1', prijs: 54191 }), InventoryPrice: 50731 };
  const t = maak(INST, { used: [] });
  await t.check(false);
  t.w.used.push({ ...A }); t.w.klok += 6 * MIN; await t.check(false);
  eis('push noemt de prijs na korting', /€ 50731/.test(t.pushes[0]?.message || ''), t.pushes[0]?.message.split('\n')[0]);
  eis('overzicht toont prijs na korting', t.local.voorraad[0].prijs === 50731);

  // oude opslag (vóór v5.10): adviesprijs bewaard, geen prijsBron
  const B = { ...auto({ vin: 'XP7YAAAA2', prijs: 54191 }), InventoryPrice: 50731 };
  const u = maak(INST, { used: [{ ...B }] });
  await u.check(false);
  u.local.gemeld = { XP7YAAAA2: { t: 0, prijs: 54191 } };
  u.local.geschiedenis.XP7YAAAA2.prijzen = [[1, 54191]];
  delete u.local.prijsBron;
  const voor = u.pushes.length; u.w.klok += 6 * MIN; await u.check(false);
  eis('omzetting: geen valse prijsverlaging', u.pushes.length === voor, u.pushes.slice(voor).map(p => p.title).join(' / '));
  eis('omzetting: gemelde prijs bijgewerkt', u.local.gemeld.XP7YAAAA2.prijs === 50731);
  eis('omzetting: geschiedenis zonder nep-daling', JSON.stringify(u.local.geschiedenis.XP7YAAAA2.prijzen.map(p => p[1])) === '[50731]');
  u.w.used[0].InventoryPrice = 49731; u.w.klok += 6 * MIN; await u.check(false);
  eis('echte korting daarna wel gemeld', u.pushes.some(p => /^Prijsverlaging € 1000/.test(p.title)), u.pushes.at(-1)?.title);
  klaar();
})();
