// Світла й темна тема платформи. Поки людина не обрала сама, береться тема пристрою.
(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  let chosen = null;
  try { chosen = localStorage.getItem('osvita.theme'); } catch (e) {}
  const now = () => (chosen === 'dark' || chosen === 'light' ? chosen : system.matches ? 'dark' : 'light');
  const apply = () => {
    const dark = now() === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
    const b = document.getElementById('theme');
    if (b) { b.hidden = false; b.querySelector('span').textContent = dark ? 'Світла тема' : 'Темна тема'; }
  };
  apply(); // одразу, щоб сторінка не блимала
  system.addEventListener('change', apply);
  addEventListener('storage', (e) => { if (e.key === 'osvita.theme') { chosen = e.newValue; apply(); } });
  // Кнопка «Вгору» з'являється, коли сторінку прогорнули більш як на екран
  const arrow = () => { const u = document.getElementById('up'); if (u) u.hidden = scrollY < innerHeight * 0.8; };
  addEventListener('scroll', arrow, { passive: true });
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('up')?.addEventListener('click', () => {
      scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      document.getElementById('main')?.focus({ preventScroll: true });
    });
    document.getElementById('theme')?.addEventListener('click', () => {
      chosen = now() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('osvita.theme', chosen); } catch (e) {}
      apply();
    });
  });
})();
