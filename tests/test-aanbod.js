// Aanbodwijzigingen en dagoverzicht (v5.11), allebei aan/uit te zetten
const { maak, auto, eis, klaar } = require('./nep-chrome');
const BASIS = { interieur: ['zwart'], kleuren: ['quicksilver'], uitvoeringen: ['LRAWD'], minJaar: 2026, occJaarVan: 2026, occJaarTot: 2035, stilNacht: false, topic: 'test-topic', zoekNieuw: true, zoekOccasion: true, intervalVan: 5, intervalTot: 8 };
const MIN = 60e3, UUR = 60 * MIN;
const rood = vin => auto({ vin, kleur: 'Ultra Red', verf: 'RED_MULTICOAT', prijs: 48000 });   // buiten de filters
const titels = (t, van = 0) => t.pushes.slice(van).map(p => p.title);
(async () => {
  // 1. uit (standaard): geen aanbod-push
  const u = maak(BASIS, { used: [rood('XP7YROOD01')] });
  await u.check(false);
  u.w.used.push(rood('XP7YROOD02')); u.w.klok += 6 * MIN; await u.check(false);
  eis('uit: geen push voor auto buiten filters', u.pushes.length === 0, titels(u).join(' / '));
  eis('logboek wordt wel bijgehouden', u.local.aanbodLog.length === 1 && u.local.aanbodLog[0].r === '+');

  // 2. aan: +1 en −1 buiten filters
  const t = maak({ ...BASIS, aanbodMelden: true }, { used: [rood('XP7YROOD01'), rood('XP7YROOD02')] });
  await t.check(false);
  eis('eerste check: geen aanbod-push', t.pushes.length === 0);
  t.w.used.push(rood('XP7YROOD03')); t.w.klok += 6 * MIN; await t.check(false);
  eis('aan: push bij nieuwe auto buiten filters', /^Aanbod gewijzigd: \+1 · nu 3 Model Y's/.test(titels(t)[0] || ''), titels(t)[0]);
  eis('push heeft lage prioriteit en noemt de auto', t.pushes[0]?.priority === 2 && /\+ occasion .*Ultra Red · € 48\.000/.test(t.pushes[0].message), t.pushes[0]?.message);
  t.w.used.splice(0, 1);
  t.w.klok += 6 * MIN; await t.check(false);
  eis('1 gemiste check: nog niets', t.pushes.length === 1);
  t.w.klok += 6 * MIN; await t.check(false);
  eis('2 gemiste checks: −1 gemeld', /^Aanbod gewijzigd: −1 · nu 2/.test(titels(t, 1)[0] || ''), titels(t, 1).join(' / '));

  // 3. treffer krijgt zijn eigen push, niet nog eens in de aanbod-push
  const v = t.pushes.length;
  t.w.used.push(auto({ vin: 'XP7YZILV01' })); t.w.klok += 6 * MIN; await t.check(false);
  eis('treffer: alleen eigen push, geen dubbele aanbod-push', titels(t, v).length === 1 && !/^Aanbod/.test(titels(t, v)[0]), titels(t, v).join(' / '));

  // 4. soort net aangezet: geen stortvloed
  const I = { ...BASIS, zoekOccasion: false, aanbodMelden: true };
  const w = maak(I, { new: [rood('XP7YNIEUW1')], used: [rood('XP7YROOD01'), rood('XP7YROOD02')] });
  await w.check(false);
  I.zoekOccasion = true; w.w.klok += 6 * MIN; await w.check(false);
  eis('occasions net aangezet: geen aanbod-push voor alle occasions', w.pushes.length === 0, titels(w).join(' / '));
  await klaar2();
  async function klaar2() {
    // 5. dagoverzicht om 20:00 (klok start om 20:00)
    const d = maak({ ...BASIS, dagOverzicht: true, dagOverzichtUur: 21 }, { used: [rood('XP7YROOD01')] });
    await d.check(false);
    d.w.used.push(rood('XP7YROOD02')); d.w.klok += 10 * MIN; await d.check(false);
    eis('voor het uur: geen dagoverzicht', d.pushes.length === 0, titels(d).join(' / '));
    d.w.klok += UUR; await d.check(false);
    eis('na het uur: dagoverzicht', /^Dagoverzicht: \+1 · nu 2 Model Y's/.test(titels(d)[0] || ''), titels(d).join(' / '));
    eis('dagoverzicht noemt bijgekomen auto', /Bijgekomen \(1\):\n\+ occasion .*Ultra Red/.test(d.pushes[0]?.message || ''), d.pushes[0]?.message);
    d.w.klok += UUR; await d.check(false);
    eis('maar één per dag', d.pushes.length === 1);
    d.w.klok += 24 * UUR; await d.check(false);
    eis('volgende dag: zonder wijzigingen toch een overzicht', /^Dagoverzicht: geen wijzigingen/.test(titels(d)[1] || ''), titels(d).join(' / '));
    klaar();
  }
})();
