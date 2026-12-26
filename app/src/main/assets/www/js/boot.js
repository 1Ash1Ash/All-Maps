// Läuft vor dem ersten Bild: Farben des gewählten Designs setzen, sonst blitzt kurz das dunkle Standard-Design auf.
// Bewusst kein Modul und ohne Abhängigkeiten – die eigentliche App wird erst danach geladen (app.js: applyTheme).
(() => {
  let s = null;
  try { s = JSON.parse(localStorage.getItem('umsicht.settings.v1')); } catch { /* unlesbar: Standard */ }
  const neon = s?.style === 'neon', theme = s?.theme;
  const light = !neon && (theme === 'light' || (theme === 'system' && !matchMedia('(prefers-color-scheme: dark)').matches));
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.documentElement.dataset.style = neon ? 'neon' : 'standard';
})();
