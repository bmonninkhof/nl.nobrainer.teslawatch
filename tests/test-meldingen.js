// Elke verstuurde push komt in het logboek 'meldingen' (voor meldingen.html).
const { maak, auto, eis, klaar } = require('./nep-chrome');
(async () => {
  const inst = { interieur: ['zwart'], kleuren: ['quicksilver'], uitvoeringen: ['LRAWD'], minJaar: 2026, occJaarVan: 2026, occJaarTot: 2035, stilNacht: false, topic: 'test-topic', zoekNieuw: true, zoekOccasion: true, intervalVan: 5, intervalTot: 8 };
  const t = maak(inst, { used: [] });
  await t.check(false);                                   // eerste check: nulmeting
  t.w.used.push(auto({ vin: 'LRWYAAA1' }), auto({ vin: 'LRWYAAA2', prijs: 51000 }));
  t.w.klok += 6 * 60e3; await t.check(false);
  const log = t.local.meldingen || [];
  eis('2 pushes verstuurd', t.pushes.length === 2, t.pushes.length);
  eis('2 regels in het logboek', log.length === 2, log.length);
  eis('logregel heeft titel, tekst, tijd en link', log.every(m => m.titel && /VIN: LRWYAAA/.test(m.tekst) && m.t && m.link));
  t.w.klok += 6 * 60e3; await t.check(false);
  eis('geen dubbele regels bij volgende check', (t.local.meldingen || []).length === 2);
  klaar();
})();
