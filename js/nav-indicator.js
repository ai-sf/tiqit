(() => {
  const nav = document.querySelector('.nav-links');
  if (!nav) return;

  const KEY = 'nav-indicator';
  const links = nav.querySelectorAll('li a:not([target])'); // esclude AISF
  const active = nav.querySelector('a.active');

  const place = (a, scale) => {
    if (!a) { nav.style.setProperty('--o', 0); return; }
    const w = a.offsetWidth * scale;
    nav.style.setProperty('--w', w + 'px');
    nav.style.setProperty('--x', a.offsetLeft + (a.offsetWidth - w) / 2 + 'px');
    nav.style.setProperty('--o', 1);
  };

  const reset = () => place(active, 0.65);

  // Salva dove si trova la barra quando lasci la pagina
  const save = () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({
        x: nav.style.getPropertyValue('--x'),
        w: nav.style.getPropertyValue('--w'),
        o: nav.style.getPropertyValue('--o')
      }));
    } catch (e) {}
  };

  // Ripristina la posizione precedente senza animazione, poi anima verso quella nuova
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}

  if (saved && saved.x && saved.w) {
    nav.classList.add('no-anim');
    nav.style.setProperty('--x', saved.x);
    nav.style.setProperty('--w', saved.w);
    nav.style.setProperty('--o', saved.o || 1);
    nav.offsetWidth; // forza il reflow: il browser "fissa" il punto di partenza
    nav.classList.remove('no-anim');
  }

  reset(); // anima dalla posizione salvata a quella della pagina attiva

  links.forEach(a => a.closest('li').addEventListener('mouseenter', () => place(a, 0.8)));
  nav.addEventListener('mouseleave', reset);
  window.addEventListener('resize', reset);
  window.addEventListener('load', reset);
  window.addEventListener('pagehide', save);
})();