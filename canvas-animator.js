// CANVAS: draws the scene, handles dragging layers, zoom and pan.
import { S, stage, images, getPose, isVisible, movePivot, setProp, snapshot, emit, emitTime, selected, onTime, worldMatrix, parentMatrix, worldOpacity } from './state.js';

const canvas = document.getElementById('stage'), ctx = canvas.getContext('2d');

function drawLayer(c, l, t, alpha = 1) {
  const img = images[l.id]; if (!img || !isVisible(l)) return;
  const m = worldMatrix(l, t), p = getPose(l, t); c.save(); c.globalAlpha = alpha * worldOpacity(l, t);
  c.transform(m.a, m.b, m.c, m.d, m.e, m.f);              // parent chain + own pose in one matrix
  c.drawImage(img, -p.px * img.width, -p.py * img.height); c.restore();
}

/** Draw the clean scene (used by both the editor view and the exporter). */
export function drawScene(c, t, { onion = false, grid = false } = {}) {
  c.fillStyle = '#fff'; c.fillRect(0, 0, stage.w, stage.h);
  const sel = selected();
  if (onion && sel) {                                    // ghosts of previous/next keyframe poses
    const prev = [...sel.keys].reverse().find(k => k.t < t - 0.01), next = sel.keys.find(k => k.t > t + 0.01);
    [prev, next].forEach(k => k && drawLayer(c, sel, k.t, 0.25));
  }
  for (let i = S.project.layers.length - 1; i >= 0; i--) drawLayer(c, S.project.layers[i], t);
  if (grid) {
    c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 1; c.beginPath();
    for (let x = 0; x <= stage.w; x += 60) { c.moveTo(x, 0); c.lineTo(x, stage.h); }
    for (let y = 0; y <= stage.h; y += 60) { c.moveTo(0, y); c.lineTo(stage.w, y); }
    c.moveTo(stage.w / 2, 0); c.lineTo(stage.w / 2, stage.h); c.stroke();
  }
}

function render() {
  const v = S.view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--stage'); ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(v.zoom, 0, 0, v.zoom, v.x, v.y);
  drawScene(ctx, S.time, { onion: S.onion, grid: S.grid });
  if (S.path && selected()) {                             // dashed motion path + dots at each keyframe
    const pl = selected(), N = Math.ceil(S.project.duration * S.project.fps), org = t => worldMatrix(pl, t).transformPoint(new DOMPoint(0, 0));
    ctx.save(); ctx.strokeStyle = '#e5484d'; ctx.lineWidth = 1.5 / v.zoom; ctx.setLineDash([6 / v.zoom, 4 / v.zoom]); ctx.beginPath();
    for (let i = 0; i <= N; i++) { const o = org(i / S.project.fps); i ? ctx.lineTo(o.x, o.y) : ctx.moveTo(o.x, o.y); }
    ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#4f6df5';
    pl.keys.forEach(k => { const o = org(k.t); ctx.beginPath(); ctx.arc(o.x, o.y, 4 / v.zoom, 0, 7); ctx.fill(); });
    ctx.restore();
  }
  const l = selected();                                  // selection box + pivot marker
  if (l && images[l.id] && isVisible(l)) {
    const m = worldMatrix(l, S.time), p = getPose(l, S.time), img = images[l.id];
    ctx.save(); ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.strokeStyle = '#4f6df5'; ctx.lineWidth = 2 / (v.zoom * Math.hypot(m.a, m.b));
    ctx.strokeRect(-p.px * img.width, -p.py * img.height, img.width, img.height); ctx.restore();
    ctx.fillStyle = '#e5484d'; ctx.beginPath(); ctx.arc(m.e, m.f, (S.pivotMode ? 9 : 5) / v.zoom, 0, 7); ctx.fill();
    if (S.pivotMode) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 / v.zoom; ctx.stroke(); }     // bigger handle = draggable
  }
  document.getElementById('btnZoomReset').textContent = Math.round(v.zoom * 100) + '%';
}
onTime(render);

// Screen pixel -> stage coordinate (undoing zoom/pan)
function toWorld(e) {
  const r = canvas.getBoundingClientRect(), sx = (e.clientX - r.left) * canvas.width / r.width, sy = (e.clientY - r.top) * canvas.height / r.height;
  return { sx, sy, x: (sx - S.view.x) / S.view.zoom, y: (sy - S.view.y) / S.view.zoom };
}
function hitTest(wx, wy) {
  for (const l of S.project.layers) {                    // top of list = front
    const img = images[l.id]; if (!img || !isVisible(l) || l.locked) continue;
    const q = worldMatrix(l, S.time).inverse().transformPoint(new DOMPoint(wx, wy)), lx = q.x + getPose(l, S.time).px * img.width, ly = q.y + getPose(l, S.time).py * img.height;
    if (lx >= 0 && ly >= 0 && lx <= img.width && ly <= img.height) return l;
  }
  return null;
}

let drag = null;
canvas.addEventListener('pointerdown', e => {
  const w = toWorld(e); canvas.setPointerCapture(e.pointerId);
  if (e.shiftKey || e.button === 1) { drag = { pan: true, sx: w.sx, sy: w.sy, vx: S.view.x, vy: S.view.y }; return; }
  const sel = selected();                                 // pivot mode: grab the red handle to move the pivot
  if (S.pivotMode && sel) { const o = worldMatrix(sel, S.time).transformPoint(new DOMPoint(0, 0));
    if (Math.hypot(w.x - o.x, w.y - o.y) < 14 / S.view.zoom) { snapshot(); drag = { piv: sel }; return; } }
  const l = hitTest(w.x, w.y); S.selectedId = l ? l.id : null; emit();
  if (l && !S.pivotMode) { snapshot(); const o = worldMatrix(l, S.time).transformPoint(new DOMPoint(0, 0)); drag = { l, ox: w.x - o.x, oy: w.y - o.y }; }
});
canvas.addEventListener('pointermove', e => {
  if (!drag) return; const w = toWorld(e);
  if (drag.piv) {
    const l = drag.piv, p = getPose(l, S.time), img = images[l.id], cl = n => Math.max(-.5, Math.min(1.5, n)),
      q = worldMatrix(l, S.time).inverse().transformPoint(new DOMPoint(w.x, w.y));
    movePivot(l, cl(p.px + q.x / img.width), cl(p.py + q.y / img.height), !S.pivotAnim);
  }
  else if (drag.pan) { S.view.x = drag.vx + w.sx - drag.sx; S.view.y = drag.vy + w.sy - drag.sy; }
  else {                                                  // convert stage point into the parent's space
    const q = parentMatrix(drag.l, S.time).inverse().transformPoint(new DOMPoint(w.x - drag.ox, w.y - drag.oy));
    setProp(drag.l, 'x', Math.round(q.x)); setProp(drag.l, 'y', Math.round(q.y));
  }
  emitTime();
});
canvas.addEventListener('pointerup', () => { if (drag && !drag.pan) emit(); drag = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.1 : 0.9, toWorld(e)); }, { passive: false });

export function zoomAt(f, w = { sx: canvas.width / 2, sy: canvas.height / 2, x: stage.w / 2, y: stage.h / 2 }) {
  const z = Math.min(4, Math.max(0.25, S.view.zoom * f));
  S.view.x = w.sx - w.x * z; S.view.y = w.sy - w.y * z; S.view.zoom = z; emitTime();
}
export function resetView() { S.view = { zoom: 1, x: 0, y: 0 }; emitTime(); }
