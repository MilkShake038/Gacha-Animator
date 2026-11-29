// LAYOUT: draggable splitters. Sizes are saved in localStorage; double-click a splitter to reset it.
const root = document.documentElement;
const DEFAULTS = { '--side-w': '300px', '--tl-h': '220px' };
const LIMITS = { '--side-w': [200, 560], '--tl-h': [110, 520] };   // min/max in px

export function initLayout() {
  for (const k in DEFAULTS) {                              // restore saved sizes
    let v = DEFAULTS[k]; try { v = localStorage.getItem('gacha' + k) || v; } catch {}
    root.style.setProperty(k, v);
  }
  document.querySelectorAll('.split').forEach(h => {
    const v = h.dataset.var, horiz = h.dataset.axis === 'y', dir = +h.dataset.dir;
    h.addEventListener('pointerdown', e => {
      e.preventDefault(); h.setPointerCapture(e.pointerId);
      const start = horiz ? e.clientY : e.clientX, base = parseFloat(getComputedStyle(root).getPropertyValue(v));
      const move = ev => {
        const [lo, hi] = LIMITS[v], d = ((horiz ? ev.clientY : ev.clientX) - start) * dir;
        root.style.setProperty(v, Math.min(hi, Math.max(lo, base + d)) + 'px');
      };
      const up = () => {
        h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up);
        try { localStorage.setItem('gacha' + v, root.style.getPropertyValue(v)); } catch {}
      };
      h.addEventListener('pointermove', move); h.addEventListener('pointerup', up);
    });
    h.addEventListener('dblclick', () => {
      root.style.setProperty(v, DEFAULTS[v]); try { localStorage.removeItem('gacha' + v); } catch {}
    });
  });
  // ◧ button: hide/show the whole editing panel for a bigger stage
  document.getElementById('btnSide').onclick = () => document.getElementById('workspace').classList.toggle('side-off');
}
