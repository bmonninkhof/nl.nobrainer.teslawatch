// Willekeurige zoektijd tussen instelbare grenzen (v4.9)
const { maak, auto, eis, klaar } = require('./nep-chrome');
const BASIS = { interieur: ['zwart'], kleuren: ['quicksilver'], uitvoeringen: ['LRAWD'], minJaar: 2026, occJaarVan: 2026, occJaarTot: 2035, stilNacht: false, topic: 'test-topic', zoekNieuw: true, zoekOccasion: true };
const voorraad = { used: [auto({ vin: 'XP7YGCEK0TB000001' })] };

async function tussenpozen(t, n) {
  const uit = [];
  for (let i = 0; i < n; i++) { t.w.klok = t.alarm.huidig.when; const voor = t.w.klok; await t.alarm.vuur({ name: 'check' }); uit.push((t.alarm.huidig.when - voor) / 60e3); }
  return uit;
}
const samenvatting = x => `min ${Math.min(...x).toFixed(2)} · max ${Math.max(...x).toFixed(2)} · gem ${(x.reduce((a, b) => a + b) / x.length).toFixed(2)}`;

(async () => {
  // 1 tot 7 minuten
  let t = maak({ ...BASIS, intervalVan: 1, intervalTot: 7 }, voorraad);
  await t.alarm.installeer();
  let x = await tussenpozen(t, 300);
  eis('1 tussen 1 en 7 min, telkens anders', Math.min(...x) >= 1 && Math.max(...x) <= 7 && new Set(x).size === 300, samenvatting(x));
  eis('1 goed verspreid (onder 2 en boven 6 min komen voor)', x.some(v => v < 2) && x.some(v => v > 6));
  // oude instelling (alleen intervalMin = 15) → 12 tot 18
  t = maak({ ...BASIS, intervalMin: 15 }, voorraad);
  await t.alarm.installeer();
  x = await tussenpozen(t, 100);
  eis('2 oude instelling 15 min → tussen 12 en 18 min', Math.min(...x) >= 12 && Math.max(...x) <= 18, samenvatting(x));
  // ongeldige waarden → terugval op de oude instelling, nooit 0 of negatief
  t = maak({ ...BASIS, intervalMin: 30, intervalVan: 9, intervalTot: 3 }, voorraad);
  await t.alarm.installeer();
  x = await tussenpozen(t, 50);
  eis('3 "van" hoger dan "tot" → veilige terugval (24–36 min)', Math.min(...x) >= 24 && Math.max(...x) <= 36, samenvatting(x));
  t = maak({ ...BASIS, intervalVan: 0, intervalTot: 0 }, voorraad);
  await t.alarm.installeer();
  x = await tussenpozen(t, 50);
  eis('3 0 minuten wordt niet geaccepteerd', Math.min(...x) >= 1, samenvatting(x));
  // pauze na weigering gaat voor
  t = maak({ ...BASIS, intervalVan: 1, intervalTot: 7 }, voorraad);
  await t.alarm.installeer(); t.blok.aan = true;
  t.w.klok = t.alarm.huidig.when; await t.alarm.vuur({ name: 'check' });
  const w = (t.alarm.huidig.when - t.w.klok) / 60e3;
  eis('4 na een weigering van Tesla: eerst de pauze (≥ 30 min)', w >= 30, w.toFixed(1) + ' min');
  klaar();
})();
