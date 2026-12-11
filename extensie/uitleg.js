// Uitlegpagina: vult je eigen topic en zoekritme in, en kan een testmelding sturen.
const $ = id => document.getElementById(id);

async function vulIn() {
  const { instellingen: i } = await chrome.storage.sync.get('instellingen');
  const inst = { ...STANDAARD, ...(i || {}) };
  const topic = geldigTopic(inst.topic) ? inst.topic : await zorgVoorTopic();
  $('topic').textContent = topic;
  $('webLink').href = `https://ntfy.sh/${encodeURIComponent(topic)}`;
  const [van, tot] = intervalGrenzen(inst);
  $('ritme').textContent = `nu ${van} tot ${tot} minuten`;
  $('versie').textContent = `Versie ${chrome.runtime.getManifest().version}`;
}

$('kopieer').onclick = async () => {
  try { await navigator.clipboard.writeText($('topic').textContent); $('kopieer').textContent = 'Gekopieerd ✓'; }
  catch (e) { $('kopieer').textContent = 'Selecteer en kopieer zelf'; }
  setTimeout(() => { $('kopieer').textContent = 'Kopiëren'; }, 1800);
};

$('test').onclick = async () => {
  $('test').disabled = true; $('testUitslag').textContent = 'Versturen…';
  try {
    const r = await chrome.runtime.sendMessage('testMelding');
    $('testUitslag').textContent = r?.ok ? 'Verstuurd ✓ Kijk op je telefoon.' : `Mislukt: ${r?.fout || 'onbekende fout'}`;
  } catch (e) { $('testUitslag').textContent = `Mislukt: ${e.message}`; }
  $('test').disabled = false;
};

vulIn();
chrome.storage.onChanged.addListener((w, gebied) => { if (gebied === 'sync' && w.instellingen) vulIn(); });
