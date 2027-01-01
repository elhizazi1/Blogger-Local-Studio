/* Local-only appearance preference for the public Studio website. */
(() => {
  const root = document.documentElement;
  const key = 'bls-site-appearance';
  let mode = 'light';
  try {
    if (localStorage.getItem(key) === 'dark') mode = 'dark';
  } catch {}
  const apply = () => {
    root.dataset.theme = mode;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = mode === 'dark' ? '#142b2a' : '#299e94';
    const trigger = document.querySelector('.theme-trigger');
    if (trigger) {
      const ar = root.lang === 'ar';
      const label = mode === 'dark'
        ? (ar ? 'تفعيل الوضع الفاتح' : 'Switch to light mode')
        : (ar ? 'تفعيل الوضع الغامق' : 'Switch to dark mode');
      trigger.setAttribute('aria-label', label);
      trigger.title = label;
    }
  };
  apply();
  window.addEventListener('storage', event => {
    if (event.key !== key) return;
    mode = event.newValue === 'dark' ? 'dark' : 'light';
    apply();
  });
  document.addEventListener('DOMContentLoaded', () => {
    const controls = document.querySelector('.theme-switcher');
    if (!controls) return;
    const trigger = controls.querySelector('.theme-trigger');
    trigger.addEventListener('click', () => {
      mode = mode === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(key, mode); } catch {}
      apply();
    });
    apply();
    controls.hidden = false;
  });
})();
