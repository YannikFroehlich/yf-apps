/*
 * Large view for images, optional: zoom, previous/next, download. Look: section 9 of yfserver.css (.yf-lb).
 *
 *   <script src="yfserver/yf-lightbox.js" defer></script>
 *   YFLightbox.open([{ src, caption }, …], index, { files: false })   // files: false = no download / new tab (app shells)
 *
 * Which image it is ("1 / 6") stands at the top left, the caption below the image. Language from <html lang>.
 * Zoom: buttons, Ctrl + wheel, pinch, double-click, + − 0 1. Zoomed in: drag or wheel to pan (Shift: sideways). Browse: arrows, ← →, swipe. Back (Android) closes it.
 * Zoom and pan are a transform on the fitted image (scale 1 = fitted); the shown level is relative to its own pixels.
 */
(() => {
  const words = {
    de: { view: 'Bildansicht', out: 'Verkleinern', in: 'Vergrößern', fit: 'Einpassen', full: 'Originalgröße', load: 'Herunterladen', tab: 'Neuer Tab', close: 'Schließen', prev: 'Vorheriges Bild', next: 'Nächstes Bild', failed: 'Das Bild konnte nicht geladen werden.' },
    en: { view: 'Image view', out: 'Zoom out', in: 'Zoom in', fit: 'Fit', full: 'Original size', load: 'Download', tab: 'New tab', close: 'Close', prev: 'Previous image', next: 'Next image', failed: 'The image could not be loaded.' },
  };
  const paths = {
    out: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6"/>', in: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M8 11h6M11 8v6"/>',
    load: '<path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/>', tab: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>', prev: '<path d="m15 5-7 7 7 7"/>', next: '<path d="m9 5 7 7-7 7"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[n]}</svg>`;

  let dlg, stage, img, at = {}, t;
  let items = [], index = 0, openedAt = 0;
  let scale = 1, x = 0, y = 0;
  let entry = false, leaving = false; // entry: the view owns a history entry; leaving: it is just being taken back

  function build() {
    t = words[document.documentElement.lang.slice(0, 2)] || words.en;
    const round = (n, more = '') => `<button type="button" class="yf-lb-btn" data-lb="${n}" aria-label="${t[n]}" title="${t[n]}"${more}>${icon(n)}</button>`;
    dlg = document.createElement('dialog');
    dlg.className = 'yf-lb';
    dlg.setAttribute('aria-label', t.view);
    dlg.innerHTML = `<div class="yf-lb-bar">
        <span class="yf-lb-count" data-lb="count" aria-live="polite"></span>
        ${round('out')}<output class="yf-lb-level" data-lb="level"></output>${round('in')}
        <button type="button" class="yf-lb-btn is-text" data-lb="fit">${t.fit}</button>
        <button type="button" class="yf-lb-btn is-text" data-lb="full" title="${t.full}">100 %</button>
        <a class="yf-lb-btn is-file" data-lb="load" download title="${t.load}" aria-label="${t.load}">${icon('load')}<span>${t.load}</span></a>
        <a class="yf-lb-btn is-file" data-lb="tab" target="_blank" rel="noopener" title="${t.tab}" aria-label="${t.tab}">${icon('tab')}<span>${t.tab}</span></a>
        ${round('close', ' autofocus')}
      </div>
      <div class="yf-lb-stage">${round('prev')}<img alt="" draggable="false">${round('next')}<p class="yf-lb-failed" hidden>${t.failed}</p></div>
      <p class="yf-lb-cap" data-lb="cap"></p>`;
    dlg.querySelectorAll('[data-lb]').forEach((el) => { at[el.dataset.lb] = el; });
    stage = dlg.querySelector('.yf-lb-stage');
    img = stage.querySelector('img');
    document.body.append(dlg);
    listen();
  }

  // ---- Zoom ----
  const full = () => (img.offsetWidth ? Math.max(1, img.naturalWidth / img.offsetWidth) : 1); // the scale that shows its own pixels
  const most = () => Math.max(8, full() * 2);

  function apply(soft) {
    const spare = (a, b) => Math.max(0, (a * scale - b) / 2); // an edge of the image never comes into the picture
    const [w, h] = [spare(img.offsetWidth, stage.clientWidth), spare(img.offsetHeight, stage.clientHeight)];
    [x, y] = [Math.min(w, Math.max(-w, x)), Math.min(h, Math.max(-h, y))];
    img.classList.toggle('is-soft', !!soft);
    img.classList.toggle('is-zoomed', scale > 1);
    img.style.transform = scale > 1 ? `translate(${x}px, ${y}px) scale(${scale})` : '';
    at.level.textContent = img.naturalWidth && img.offsetWidth ? `${Math.round(scale * img.offsetWidth / img.naturalWidth * 100)} %` : '';
    at.out.disabled = scale <= 1;
    at.in.disabled = scale >= most();
  }

  // Keeps the point (of the screen) over the same place of the image; without one, the middle
  function zoom(to, point, soft) {
    to = Math.min(most(), Math.max(1, to));
    if (point) {
      const r = stage.getBoundingClientRect();
      const [px, py] = [point.x - r.left - r.width / 2, point.y - r.top - r.height / 2];
      [x, y] = [px - (px - x) * to / scale, py - (py - y) * to / scale];
    } else [x, y] = [x * to / scale, y * to / scale];
    scale = to;
    apply(soft);
  }

  // ---- Images ----
  function show(n) {
    index = (n + items.length) % items.length;
    const { src, caption = '' } = items[index], many = items.length > 1;
    [scale, x, y] = [1, 0, 0];
    img.classList.add('is-loading');
    img.nextElementSibling.nextElementSibling.hidden = true;
    img.removeAttribute('src'); // so the last image does not stay while this one loads
    img.src = src;
    img.alt = caption;
    at.cap.textContent = caption;
    at.cap.hidden = !caption;
    at.count.textContent = `${index + 1} / ${items.length}`;
    at.prev.hidden = at.next.hidden = !many;
    at.load.href = at.tab.href = src;
    at.load.download = src.startsWith('blob:') ? 'image' : decodeURIComponent(new URL(src, location.href).pathname.split('/').pop());
    apply();
    if (many) for (const d of [1, -1]) new Image().src = items[(index + d + items.length) % items.length].src;
  }

  function open(list, n = 0, { files = true } = {}) {
    if (!list.length || dlg?.open) return;
    if (!dlg) build();
    items = list;
    at.load.hidden = at.tab.hidden = !files;
    openedAt = performance.now();
    dlg.showModal();
    show(n);
    history.pushState(history.state, '');
    entry = true;
  }

  // Browsers ignore "download" for other sites (images from repo.yfserver.de): fetch it first; if that fails, show it in a tab
  async function download(e) {
    const { href, download: name } = at.load;
    if (href.startsWith('blob:') || new URL(href).origin === location.origin) return;
    e.preventDefault();
    try {
      const answer = await fetch(href);
      if (!answer.ok) throw new Error(answer.status);
      const url = URL.createObjectURL(await answer.blob());
      Object.assign(document.createElement('a'), { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { window.open(href, '_blank', 'noopener'); }
  }

  // ---- Input ----
  function listen() {
    const acts = {
      out: () => zoom(scale / 1.25, null, true), in: () => zoom(scale * 1.25, null, true), fit: () => zoom(1, null, true), full: () => zoom(full(), null, true),
      prev: () => show(index - 1), next: () => show(index + 1), close: () => dlg.close(), load: download,
    };
    let moved = false; // a drag, swipe or pinch is no click
    dlg.addEventListener('click', (e) => {
      const act = e.target.closest('[data-lb]')?.dataset.lb;
      if (acts[act]) acts[act](e);
      else if ((e.target === dlg || e.target === stage) && !moved && performance.now() - openedAt > 400) dlg.close(); // beside the image; not the second half of a double-click that opened it
    });
    img.addEventListener('load', () => { img.classList.remove('is-loading'); apply(); });
    img.addEventListener('error', () => { if (img.getAttribute('src')) img.nextElementSibling.nextElementSibling.hidden = false; });
    img.addEventListener('dblclick', (e) => zoom(scale > 1 ? 1 : Math.max(2.5, full()), e, true));
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : 1;
      let [dx, dy] = [e.deltaX * unit, e.deltaY * unit];
      // A pinch on a trackpad also comes with ctrlKey, in much smaller steps than a wheel: hence the limit
      if (e.ctrlKey) return zoom(scale * Math.exp(-Math.min(25, Math.max(-25, dy)) * 0.01), e);
      if (e.shiftKey && !dx) [dx, dy] = [dy, 0]; // Chrome swaps them itself, Firefox does not
      [x, y] = [x - dx, y - dy];
      apply();
    }, { passive: false });
    dlg.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const act = { ArrowLeft: 'prev', ArrowRight: 'next', '+': 'in', '=': 'in', '-': 'out', 0: 'fit', 1: 'full' }[e.key];
      if (!act) return;
      e.preventDefault();
      if (!at[act].hidden) acts[act]();
    });

    const fingers = new Map();
    let from = null, pinch = null;
    const middle = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, far: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
    const start = () => { const [p] = fingers.values(); from = p && { px: p.x, py: p.y, x, y, zoomed: scale > 1 }; };
    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.pointerType === 'mouse' && e.button) return;
      if (!fingers.size) moved = false;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) { pinch = { ...middle(), scale }; from = null; moved = true; } else if (fingers.size === 1) start();
    });
    addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch) {
        const now = middle();
        [x, y] = [x + now.x - pinch.x, y + now.y - pinch.y];
        [pinch.x, pinch.y] = [now.x, now.y];
        zoom(pinch.scale * now.far / pinch.far, now);
      } else if (from) {
        const [dx, dy] = [e.clientX - from.px, e.clientY - from.py];
        if (Math.hypot(dx, dy) > 4) moved = true;
        if (from.zoomed) { [x, y] = [from.x + dx, from.y + dy]; apply(); }
      }
    });
    const end = (e) => {
      if (!fingers.delete(e.pointerId)) return;
      if (pinch) { if (fingers.size < 2) { pinch = null; start(); if (from) from.zoomed = true; } } // the finger that stays pans on, it does not swipe
      else if (from && !from.zoomed && e.type === 'pointerup' && items.length > 1) {
        const [dx, dy] = [e.clientX - from.px, e.clientY - from.py];
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) show(index + (dx < 0 ? 1 : -1));
      }
      if (!fingers.size) from = null;
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    addEventListener('resize', () => dlg.open && apply());

    dlg.addEventListener('close', () => {
      fingers.clear();
      pinch = from = null;
      if (entry) { entry = false; leaving = true; history.back(); }
    });
    addEventListener('popstate', () => {
      if (leaving) leaving = false;
      else if (entry) { entry = false; dlg.close(); }
    });
  }

  window.YFLightbox = { open };
})();
