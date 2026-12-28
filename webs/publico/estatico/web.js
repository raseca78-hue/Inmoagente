/* Filtros, galería y compartir. Sin esto la web también se ve entera. */
(() => {
  const $ = (i) => document.getElementById(i);
  const filtros = $('filtros');
  if (filtros) {
    const fichas = [...document.querySelectorAll('.ficha')];
    const v = (i) => ($(i) ? $(i).value : '');
    const pintar = () => {
      const max = Number(v('f-precio').replace(/\D/g, '')) || Infinity;
      let n = 0;
      for (const f of fichas) {
        const d = f.dataset;
        const si = (!v('f-op') || d.op === v('f-op')) && (!v('f-zona') || d.zona === v('f-zona')) && Number(d.precio) <= max && Number(d.hab) >= Number(v('f-hab'));
        f.hidden = !si;
        if (si) n++;
      }
      $('cuantas').textContent = n === 1 ? '1 anuncio' : `${n} anuncios`;
      $('nada').hidden = n > 0;
    };
    filtros.hidden = false;
    filtros.addEventListener('input', pintar);
    filtros.addEventListener('submit', (e) => e.preventDefault());
    pintar();
  }
  const carril = $('carril');
  if (carril && $('sig')) {
    const total = carril.children.length;
    const paso = () => carril.firstElementChild.offsetWidth + 10;
    const alFinal = () => carril.scrollLeft > 0 && carril.scrollLeft + carril.clientWidth >= carril.scrollWidth - 4;
    const mover = (d) => {
      const i = Math.round(carril.scrollLeft / paso()) + d;
      const a = i < 0 ? total - 1 : d > 0 && alFinal() ? 0 : i;
      carril.scrollTo({ left: a * paso(), behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    };
    $('sig').hidden = $('ant').hidden = false;
    $('sig').onclick = () => mover(1);
    $('ant').onclick = () => mover(-1);
    carril.onkeydown = (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      mover(e.key === 'ArrowRight' ? 1 : -1);
    };
    carril.onscroll = () => { $('cuenta').textContent = `${alFinal() ? total : Math.round(carril.scrollLeft / paso()) + 1} de ${total}`; };
  }
  const c = $('compartir');
  if (c && (navigator.share || navigator.clipboard)) {
    c.hidden = false;
    c.onclick = async () => {
      const url = document.querySelector('link[rel=canonical]').href;
      try {
        if (navigator.share) await navigator.share({ title: c.dataset.titulo, url });
        else { await navigator.clipboard.writeText(url); c.textContent = 'Enlace copiado'; }
      } catch { /* Lo ha cancelado. */ }
    };
  }
})();
