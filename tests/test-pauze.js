// Pushmeldingen pauzeren of stoppen (v5.15): zoeken gaat door, pushes niet, en na de pauze geen stapel
const { maak, auto, eis, klaar } = require('./nep-chrome');
const INST = { interieur: ['zwart'], kleuren: ['quicksilver'], uitvoeringen: ['LRAWD'], minJaar: 2026, occJaarVan: 2026, occJaarTot: 2035, stilNacht: false, topic: 'test-topic', zoekNieuw: true, zoekOccasion: true, intervalVan: 5, intervalTot: 8 };
const MIN = 60e3;
(async () => {
  const t = maak(INST, { used: [] });
  await t.check(false);
  t.local.pushPauze = { tot: t.w.klok + 60 * MIN };
  t.w.used.push(auto({ vin: 'XP7YPAUZE1' })); t.w.klok += 6 * MIN; await t.check(false);
  eis('tijdens pauze: geen push', t.pushes.length === 0);
  eis('tijdens pauze: wel in het logboek, als niet verstuurd', t.local.meldingen?.at(-1)?.gepauzeerd === true, JSON.stringify(t.local.meldingen?.at(-1)?.titel));
  eis('tijdens pauze: zoeken gaat door', t.local.voorraad.length === 1);
  t.w.klok += 60 * MIN; await t.check(false);
  eis('na de pauze: geen melding alsnog over dezelfde auto', t.pushes.length === 0);
  t.w.used.push(auto({ vin: 'XP7YPAUZE2' })); t.w.klok += 6 * MIN; await t.check(false);
  eis('na de pauze: nieuwe auto wel gemeld', t.pushes.length === 1 && /XP7YPAUZE2/.test(t.pushes[0].message));
  t.local.pushPauze = { tot: 0 };      // uit tot je ze weer aanzet
  t.w.used.push(auto({ vin: 'XP7YPAUZE3' })); t.w.klok += 24 * 60 * MIN; await t.check(false);
  eis('uit: ook een dag later geen push', t.pushes.length === 1);
  eis('badge toont "uit"-stand niet bij matches, wel grijs', t.badge.kleur === '#6b7280', t.badge.kleur);
  klaar();
})();
