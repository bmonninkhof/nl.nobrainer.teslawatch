// Bijna-treffers, met de instellingen en de auto's van 10-11-2026
const { maak, auto, eis, klaar } = require('./nep-chrome');
const INST = { interieur: ['zwart'], intervalMin: 30, kleuren: ['stealth_grey', 'marine_blue', 'quicksilver', 'red_multicoat'], minJaar: 2026, occJaarTot: 2035, occJaarVan: 2026, occMaxKm: 20000,
  prijsdaling: true, schadevrij: false, stilNacht: false, topic: 'test-topic', trekhaak: true, uitvoeringen: ['LRAWD', 'PAWD', 'LRRWD'], velgen: ['19', '20', '21', 'overig'],
  voorwaarden: ['schoon', 'herstel', 'gerepareerd'], zoekNieuw: true, zoekOccasion: true };
const used = [auto({ vin: 'XP7YGCEK0TB000722', km: 22022, prijs: 55200 }),                 // 07:25: te veel km
              auto({ vin: 'XP7YGCEK0TB000698', km: 16698, prijs: 55900, trekhaak: false }),
              auto({ vin: 'XP7YGCEK0TB000999', km: 24000, prijs: 54000 })];               // 20% te veel: geen bijna-treffer
const nieuw = [auto({ vin: 'XP7YGCER0TB000491', trim: 'PRRWD', naam: 'Premium Long Range achterwielaandrijving', kleur: 'Marine Blue', verf: 'BLUE', km: 4, prijs: 55491, trekhaak: false, wiel: 'TWENTY' }),
               auto({ vin: 'XP7YGCEL0UB000991', jaar: 2027, trim: 'PAWD', naam: 'Performance All-Wheel Drive', kleur: 'Pearl White', verf: 'WHITE', km: 4, prijs: 63991, trekhaak: false, wiel: 'TWENTY_ONE' })];

(async () => {
  let t = maak(INST, { used, new: nieuw });
  let o = await t.check(false);
  console.log(t.pushes.map(p => '     ' + p.title).join('\n'));
  eis('1 drie bijna-treffers gemeld', o.matches === 0 && o.bijna === 3 && o.verstuurd === 3, JSON.stringify({ treffers: o.matches, bijna: o.bijna, verstuurd: o.verstuurd }));
  eis('1 niet gemeld: 24.000 km (20% boven limiet) en Pearl White', !t.pushes.some(p => /000999|000991/.test(p.message)));
  eis('1 titel zegt waarom', t.pushes.some(p => /Bijna-treffer \(22\.022 km\)/.test(p.title)) && t.pushes.some(p => /Bijna-treffer \(geen trekhaak\).*Marine Blue/.test(p.title)));
  o = await t.check(false);
  eis('2 tweede check: niets dubbel', o.verstuurd === 0 && o.al_gemeld === 3);
  t.w.used[0].TotalPrice = 54500; o = await t.check(false);
  eis('3 prijsverlaging van een bijna-treffer', o.verstuurd === 1 && /Prijsverlaging € 700: Bijna-treffer/.test(t.pushes.at(-1).title), t.pushes.at(-1).title);
  const v = t.local.voorraad.find(a => a.vin.endsWith('000722'));
  eis('4 overzicht kent de bijna-reden', v.bijna && v.bijna.join() === '22.022 km', JSON.stringify(v.bijna));
  t = maak({ ...INST, bijnaTreffers: false }, { used, new: nieuw }); o = await t.check(false);
  eis('5 bijna-treffers uitgezet: niets gemeld (zoals v4.7)', o.verstuurd === 0 && !o.bijna);
  t = maak({ ...INST, occMaxKm: 0 }, { used, new: nieuw }); o = await t.check(false);
  eis('6 geen km-limiet: alleen trekhaak telt als zacht', o.matches === 2 && o.bijna === 2, JSON.stringify({ treffers: o.matches, bijna: o.bijna }));
  klaar();
})();
