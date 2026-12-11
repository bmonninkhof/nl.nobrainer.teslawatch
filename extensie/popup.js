const $ = id => document.getElementById(id);

function vinkjes(el, lijst, gekozen, naam) {
  el.innerHTML = '';
  for (const item of lijst) {
    const l = document.createElement('label');
    l.innerHTML = `<input type="checkbox" name="${naam}" value="${item.id}"> ${item.label}`;
    l.querySelector('input').checked = gekozen.includes(item.id);
    el.appendChild(l);
  }
}

function toonStatus(o) {
  if (!o) { $('status').textContent = 'Nog geen check gedaan.'; return; }
  if (o.bezig) { $('status').textContent = 'Er loopt al een check, even geduld…'; return; }
  if (o.stil) { $('status').textContent = `Stil (00–06) · ${o.tijd}`; return; }
  if (o.leeg) { $('status').textContent = `Niets te zoeken: vink Nieuw of Occasions aan.\n${o.tijd}`; return; }
  const klok = t => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  if (o.gepauzeerd) { $('status').textContent = `Gepauzeerd tot ${klok(o.tot)}: Tesla weigerde de toegang (${o.reden || 'blokkade'}).\n"Nu checken" probeert het toch.`; return; }
  if (o.fout) { $('status').textContent = `FOUT: ${o.fout}\n${o.tijd}` + (o.pauzeTot ? `\nPauze tot ${klok(o.pauzeTot)} (Tesla weigert toegang)` : ''); return; }
  const delen = [];
  if (o.zochtNieuw ?? true) delen.push(`${o.nieuw ?? o.resultaten} nieuw`);
  if (o.zochtOccasion) delen.push(`${o.occasions} occasions`);
  $('status').textContent = `${delen.join(', ')} · ${o.matches} match(es)${o.bijna ? ` + ${o.bijna} bijna` : ''}\n${o.verstuurd} nieuw gemeld, ${o.al_gemeld} al gemeld\nlaatste check ${o.tijd}` + (o.fouten?.length ? `\nFouten: ${o.fouten.join(', ')}` : '');
}

// Veiligheidsmodus na een blokkade: label naast de titel (vaste hoogte, popup groeit niet)
function toonVeilig(inst, voorzichtigTot) {
  const [van, tot] = zoekGrenzen(inst, true), [nVan, nTot] = intervalGrenzen(inst);
  const actief = voorzichtigTot > Date.now() && (van !== nVan || tot !== nTot);
  const einde = actief ? new Date(voorzichtigTot).toLocaleString('nl-NL', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  $('veilig').textContent = actief ? `🛡 Veiligheidsmodus tot ${einde} · om de ${van}–${tot} min (normaal ${nVan}–${nTot})` : '';
}

let huidigTopic = '';

async function opslaan() {
  const kies = n => [...document.querySelectorAll(`input[name=${n}]:checked`)].map(i => i.value);
  const topic = $('topic').value.trim();
  const topicOk = geldigTopic(topic);
  $('topic').classList.toggle('fout', !topicOk);
  if (topicOk) huidigTopic = topic;
  const instellingen = {
    zoekNieuw: $('zoekNieuw').checked, zoekOccasion: $('zoekOccasion').checked,
    kleuren: kies('kleur'), uitvoeringen: kies('uitv'), interieur: kies('int'), velgen: kies('velg'),
    trekhaak: $('trekhaak').checked, voorwaarden: kies('vw'), schadevrij: false, occMaxKm: Math.max(0, Number($('occMaxKm').value) || 0),
    minJaar: Number($('minJaar').value) || 0,
    occJaarVan: Number($('occJaarVan').value) || 0, occJaarTot: Number($('occJaarTot').value) || 9999,
    stilNacht: $('stilNacht').checked, prijsdaling: $('prijsdaling').checked, bijnaTreffers: $('bijnaTreffers').checked, wegMelden: $('wegMelden').checked, aanbodMelden: $('aanbodMelden').checked, dagOverzicht: $('dagOverzicht').checked, dagOverzichtUur: Number($('dagOverzichtUur').value), topic: huidigTopic, intervalVan: Number($('intervalVan').value), intervalTot: Number($('intervalTot').value), veiligMin: Number($('veiligMin').value)
  };
  await chrome.storage.sync.set({ instellingen });
  toonVeilig({ ...STANDAARD, ...instellingen }, (await chrome.storage.local.get('voorzichtigTot')).voorzichtigTot);
  const i = instellingen;
  $('opgeslagen').textContent = !topicOk ? 'Opgeslagen, maar topic ongeldig: vorige blijft actief'
    : !i.zoekNieuw && !i.zoekOccasion ? 'Let op: vink Nieuw en/of Occasions aan'
    : !i.kleuren.length || !i.uitvoeringen.length || !i.interieur.length || !i.velgen.length ? 'Let op: kies minstens één kleur, uitvoering, interieur en velgmaat'
    : i.zoekOccasion && !i.voorwaarden.length ? 'Let op: kies minstens één voorwaarde voor occasions'
    : !(i.intervalVan >= INTERVAL_MIN && i.intervalTot >= i.intervalVan && i.intervalTot <= INTERVAL_MAX) ? `Let op: zoektijd moet tussen ${INTERVAL_MIN} en ${INTERVAL_MAX} min liggen, "van" niet hoger dan "tot"`
    : (i.intervalVan + i.intervalTot) / 2 < 5 ? 'Opgeslagen ✓ · let op: zo vaak zoeken vergroot de kans op een blokkade door Tesla'
    : i.zoekOccasion && i.occJaarVan > i.occJaarTot ? 'Let op: occasion-bouwjaar "van" is hoger dan "t/m"'
    : 'Opgeslagen ✓';
  setTimeout(() => { if ($('opgeslagen').textContent === 'Opgeslagen ✓') $('opgeslagen').textContent = ''; }, 1500);
}

// Alles direct opbouwen zodat de popup meteen zijn definitieve grootte heeft:
// op macOS tekent Chrome een popup die na het openen nog groeit soms niet.
for (let u = 7; u <= 23; u++) $('dagOverzichtUur').append(new Option(`${String(u).padStart(2, '0')}:00`, u));
vinkjes($('kleuren'), KLEUREN, [], 'kleur');
vinkjes($('uitvoeringen'), UITVOERINGEN, [], 'uitv');
vinkjes($('interieur'), INTERIEURS, [], 'int');
vinkjes($('velgen'), VELGEN, [], 'velg');
vinkjes($('voorwaarden'), VOORWAARDEN, [], 'vw');

(async () => {
  const { instellingen: i } = await chrome.storage.sync.get('instellingen');
  const inst = { ...STANDAARD, ...(i || {}) };
  const vink = (naam, lijst) => { for (const cb of document.querySelectorAll(`input[name=${naam}]`)) cb.checked = lijst.includes(cb.value); };
  vink('kleur', inst.kleuren); vink('uitv', inst.uitvoeringen); vink('int', inst.interieur); vink('velg', inst.velgen);
  $('trekhaak').checked = inst.trekhaak;
  vink('vw', gekozenVoorwaarden(inst));
  $('occMaxKm').value = Number(inst.occMaxKm) > 0 ? inst.occMaxKm : '';
  $('zoekNieuw').checked = inst.zoekNieuw;
  $('zoekOccasion').checked = inst.zoekOccasion;
  $('minJaar').value = inst.minJaar;
  $('occJaarVan').value = inst.occJaarVan;
  $('occJaarTot').value = inst.occJaarTot;
  $('stilNacht').checked = inst.stilNacht;
  $('prijsdaling').checked = inst.prijsdaling;
  $('bijnaTreffers').checked = inst.bijnaTreffers;
  $('wegMelden').checked = inst.wegMelden;
  $('aanbodMelden').checked = inst.aanbodMelden;
  $('dagOverzicht').checked = inst.dagOverzicht;
  $('dagOverzichtUur').value = inst.dagOverzichtUur;
  [$('intervalVan').value, $('intervalTot').value] = intervalGrenzen(inst);
  $('veiligMin').value = veiligMinVan(inst);
  huidigTopic = geldigTopic(inst.topic) ? inst.topic : await zorgVoorTopic();
  $('topic').value = huidigTopic;
  document.body.addEventListener('change', opslaan);
  $('topic').addEventListener('input', () => $('topic').classList.toggle('fout', !geldigTopic($('topic').value.trim())));

  const { laatste, volgendeCheck, voorzichtigTot } = await chrome.storage.local.get(['laatste', 'volgendeCheck', 'voorzichtigTot']);
  toonStatus(laatste);
  toonVeilig(inst, voorzichtigTot);
  if (volgendeCheck > Date.now() && !laatste?.gepauzeerd) $('status').textContent += `\nvolgende check om ${new Date(volgendeCheck).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;

  // Pushmeldingen pauzeren / stoppen (staat los van de zoekinstellingen, in storage.local)
  const toonPauze = p => {
    const sel = $('pushPauze'); sel.querySelector('option[value=huidig]')?.remove();
    if (!pushGepauzeerd(p)) { sel.value = 'aan'; $('pauzeInfo').textContent = ''; return; }
    if (p.tot) { sel.prepend(new Option(`pauze tot ${new Date(p.tot).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' })}`, 'huidig')); sel.value = 'huidig'; } else sel.value = 'uit';
    $('pauzeInfo').textContent = '🔕';
  };
  toonPauze((await chrome.storage.local.get('pushPauze')).pushPauze);
  $('pushPauze').addEventListener('change', async e => {
    e.stopPropagation();
    const v = $('pushPauze').value, nu = Date.now();
    if (v === 'huidig') return;
    let p = null;
    if (v === '1' || v === '4') p = { tot: nu + Number(v) * 3600e3 };
    else if (v === 'morgen') { const d = new Date(nu); d.setDate(d.getDate() + 1); d.setHours(7, 0, 0, 0); p = { tot: d.getTime() }; }
    else if (v === 'uit') p = { tot: 0 };
    if (p) await chrome.storage.local.set({ pushPauze: p }); else await chrome.storage.local.remove('pushPauze');
    toonPauze(p);
    $('opgeslagen').textContent = p ? `Pushmeldingen ${pauzeTekst(p)} ✓` : 'Pushmeldingen weer aan ✓';
    setTimeout(() => { $('opgeslagen').textContent = ''; }, 2500);
  });

  $('inTab').onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };
  $('overzicht').onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL('overzicht.html') }); window.close(); };
  $('geschiedenis').onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL('geschiedenis.html') }); window.close(); };
  $('meldingen').onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL('meldingen.html') }); window.close(); };
  $('uitleg').onclick = () => { chrome.tabs.create({ url: chrome.runtime.getURL('uitleg.html') }); window.close(); };

  $('nu').onclick = async () => {
    $('nu').disabled = true; $('status').textContent = 'Bezig met checken…';
    toonStatus(await chrome.runtime.sendMessage('nuChecken'));
    $('nu').disabled = false;
  };

  $('test').onclick = async () => {
    await opslaan();
    $('test').disabled = true; $('status').textContent = `Testmelding naar "${huidigTopic}"…`;
    const r = await chrome.runtime.sendMessage('testMelding');
    $('status').textContent = r?.ok ? `Testmelding verstuurd naar "${huidigTopic}".` : `FOUT bij testmelding: ${r?.fout || 'onbekend'}`;
    $('test').disabled = false;
  };
})();
