// Licht / donker / automatisch (volgt de Mac). Staat in <head>, zodat het thema er al is vóór de pagina tekent.
// De keuze geldt voor alle pagina's van de extensie (zelfde localStorage) en wordt meteen overal doorgevoerd.
(() => {
  const zet = k => { if (k === 'light' || k === 'dark') document.documentElement.dataset.theme = k; else delete document.documentElement.dataset.theme; };
  const lees = () => { try { return localStorage.getItem('thema') || 'auto'; } catch (e) { return 'auto'; } };
  zet(lees());

  function schakelaar() {
    const plek = document.getElementById('thema');
    if (!plek) return;
    plek.className = 'thema'; plek.textContent = '';
    plek.setAttribute('role', 'group'); plek.setAttribute('aria-label', 'Weergave');
    for (const [k, tekst, uitleg] of [['light', '☀ Licht', 'Lichte weergave'], ['auto', 'Auto', 'Volgt de instelling van je Mac'], ['dark', '☾ Donker', 'Donkere weergave']]) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = tekst; b.title = uitleg;
      if (lees() === k) b.className = 'aan';
      b.onclick = () => { try { localStorage.setItem('thema', k); } catch (e) {} zet(k); schakelaar(); };
      plek.appendChild(b);
    }
  }
  document.addEventListener('DOMContentLoaded', schakelaar);
  window.addEventListener('storage', e => { if (e.key === 'thema') { zet(lees()); schakelaar(); } });
})();
