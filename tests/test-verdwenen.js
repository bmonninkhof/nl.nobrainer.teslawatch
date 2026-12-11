// Push als een gemelde auto verdwijnt (na 2 gemiste checks), en "weer beschikbaar" bij terugkomst (v5.3)
const { maak, auto, eis, klaar } = require('./nep-chrome');
const INST = { interieur: ['zwart'], kleuren: ['quicksilver'], uitvoeringen: ['LRAWD'], minJaar: 2026, occJaarVan: 2026, occJaarTot: 2035, stilNacht: false, topic: 'test-topic', zoekNieuw: true, zoekOccasion: true, intervalVan: 5, intervalTot: 8 };
const MIN = 60e3;
const A = auto({ vin: 'XP7YGCEK0TB00000A', kleur: 'Quicksilver' });                                  // voldoet
const W = auto({ vin: 'XP7YGCEK0TB00000W', kleur: 'Pearl White', verf: 'WHITE' });                   // voldoet niet
const weg = t => t.pushes.filter(p => /^Verdwenen/.test(p.title));

(async () => {
  let t = maak(INST, { used: [W] });
  const stap = async (n = 1) => { for (let i = 0; i < n; i++) { t.w.klok += 6 * MIN; await t.check(false); } };
  await t.check(false);
  t.w.used.push({ ...A }); await stap();
  eis('1 A gemeld als nieuw', t.pushes.some(p => /Quicksilver/.test(p.title) && !/Verdwenen/.test(p.title)));
  await stap(30);                                   // 3 uur online
  t.w.used = t.w.used.filter(c => c.VIN !== A.VIN);
  await stap();
  eis('2 na 1 gemiste check nog geen push', weg(t).length === 0);
  await stap();
  eis('3 na 2 gemiste checks push "Verdwenen"', weg(t).length === 1, weg(t)[0]?.title + ' | ' + weg(t)[0]?.message.split('\n')[0]);
  eis('3 bericht noemt duur online en VIN', /Stond 3 uur online/.test(weg(t)[0].message) && weg(t)[0].message.includes(A.VIN));
  await stap(10);
  eis('4 geen herhaling', weg(t).length === 1);
  t.w.used.push({ ...A }); const voor = t.pushes.length; await stap();
  eis('5 terug (binnen 6 uur) → "Weer beschikbaar"', t.pushes.slice(voor).some(p => /^Weer beschikbaar/.test(p.title)), t.pushes.slice(voor).map(p => p.title).join(' / '));
  t.w.used = t.w.used.filter(c => c.VIN !== A.VIN); await stap(2);
  eis('6 tweede keer weg → opnieuw "Verdwenen"', weg(t).length === 2);
  t.w.used = t.w.used.filter(c => c.VIN !== W.VIN); await stap(3);
  eis('7 auto buiten je eisen verdwijnt: geen push', weg(t).length === 2);

  // uitgezet
  t = maak({ ...INST, wegMelden: false }, { used: [] });
  await t.check(false); t.w.used.push({ ...A }); t.w.klok += 6 * MIN; await t.check(false);
  t.w.used = []; for (let i = 0; i < 4; i++) { t.w.klok += 6 * MIN; await t.check(false); }
  eis('8 optie uit → geen "Verdwenen"-push', weg(t).length === 0);
  // geblokkeerde check telt niet als gemist
  t = maak(INST, { used: [] });
  await t.check(false); t.w.used.push({ ...A }); t.w.klok += 6 * MIN; await t.check(false);
  t.blok.aan = true; for (let i = 0; i < 3; i++) { t.w.klok += 6 * MIN; await t.check(true); }
  eis('9 blokkade/mislukte checks tellen niet als verdwenen', weg(t).length === 0);
  klaar();
})();
