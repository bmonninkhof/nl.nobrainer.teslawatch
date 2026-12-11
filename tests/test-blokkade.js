// Na een blokkade: pauze, push, 24 uur lang minimaal 20 min, daarna push en weer normaal (v5.1)
const { maak, auto, eis, klaar } = require('./nep-chrome');
const BASIS = { interieur: ['zwart'], kleuren: ['quicksilver'], uitvoeringen: ['LRAWD'], minJaar: 2026, occJaarVan: 2026, occJaarTot: 2035, stilNacht: false, topic: 'test-topic', zoekNieuw: true, zoekOccasion: true, intervalVan: 1, intervalTot: 7 };
const voorraad = { used: [auto({ vin: 'XP7YGCEK0TB000001' })] };
const volgende = async t => { t.w.klok = t.alarm.huidig.when; const voor = t.w.klok; await t.alarm.vuur({ name: 'check' }); return (t.alarm.huidig.when - voor) / 60e3; };
const blokPush = t => t.pushes.filter(p => /geblokkeerd/.test(p.title));

(async () => {
  let t = maak(BASIS, voorraad);
  await t.alarm.installeer();
  await volgende(t);
  t.blok.aan = true;
  const p = await volgende(t);
  eis('1 blokkade → eerst pauze ≥ 30 min', p >= 30, p.toFixed(1));
  eis('2 push bij blokkade', blokPush(t).length === 1, blokPush(t)[0]?.message);
  eis('2 push noemt pauze en 20–25 min', /pauzeert tot/.test(blokPush(t)[0].message) && /20–25 minuten/.test(blokPush(t)[0].message));
  await volgende(t);                                  // nog steeds geblokkeerd
  eis('3 geen tweede blokkade-push tijdens voorzichtige periode', blokPush(t).length === 1, t.pushes.map(p => p.title).join(' / '));
  t.blok.aan = false;
  await volgende(t);                                  // pauze voorbij, check lukt
  const x = []; for (let i = 0; i < 40; i++) x.push(await volgende(t));
  eis('4 daarna tussen 20 en 25 min (niet 1–7)', Math.min(...x) >= 20 && Math.max(...x) <= 25, `${Math.min(...x).toFixed(1)}–${Math.max(...x).toFixed(1)}`);
  eis('4b badge oranje in veiligheidsmodus', t.badge.kleur === '#d97706' && /veiligheidsmodus/.test(t.badge.titel), `${t.badge.tekst} ${t.badge.kleur} · ${t.badge.titel}`);
  eis('4 nog geen "weer normaal"-push binnen 24 uur', !t.pushes.some(p => /weer normaal/.test(p.title)));
  t.w.klok += 24 * 3600e3; t.alarm.huidig.when = t.w.klok;
  await volgende(t);
  eis('5 na 24 uur push "weer normaal zoeken"', t.pushes.filter(p => /weer normaal/.test(p.title)).length === 1);
  const y = []; for (let i = 0; i < 40; i++) y.push(await volgende(t));
  eis('5b badge weer groen, titel normaal', t.badge.kleur === '#1a7f37' && t.badge.titel === 'Tesla voorraad-alarm', `${t.badge.kleur} · ${t.badge.titel}`);
  eis('5 daarna weer 1–7 min', Math.min(...y) >= 1 && Math.max(...y) <= 7, `${Math.min(...y).toFixed(1)}–${Math.max(...y).toFixed(1)}`);

  // 0 = uit: na de pauze meteen weer de gewone instelling
  t = maak({ ...BASIS, veiligMin: 0 }, voorraad);
  await t.alarm.installeer(); await volgende(t);
  t.blok.aan = true; await volgende(t); t.blok.aan = false; await volgende(t);
  const z = []; for (let i = 0; i < 20; i++) z.push(await volgende(t));
  eis('6 veiligMin 0 → na de pauze gewoon 1–7 min', Math.max(...z) <= 7, Math.max(...z).toFixed(1));
  // gewone instelling al trager dan 20 min → blijft ongewijzigd
  t = maak({ ...BASIS, intervalVan: 30, intervalTot: 40 }, voorraad);
  await t.alarm.installeer(); await volgende(t);
  t.blok.aan = true; await volgende(t); t.blok.aan = false; await volgende(t);
  const v = []; for (let i = 0; i < 20; i++) v.push(await volgende(t));
  eis('7 instelling 30–40 blijft 30–40', Math.min(...v) >= 30 && Math.max(...v) <= 40);
  klaar();
})();
