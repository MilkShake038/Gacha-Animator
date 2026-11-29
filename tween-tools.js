// TWEEN TOOLS: helpers that make timing and easing faster to work with.
import { S, selected, snapshot, emit, onTime, onChange, keyAt, EASES } from './state.js';
import { seek } from './timeline.js';
const $ = id => document.getElementById(id);

/** Run fn on the selected layer's keys (undoable), keep them sorted, refresh the UI. */
const edit = fn => () => {
  const l = selected();
  if (!l || !l.keys.length) return alert('Select a layer that has keyframes first.');
  snapshot(); fn(l); l.keys.sort((a, b) => a.t - b.t); emit();
};
const clampT = t => Math.max(0, Math.min(S.project.duration, +t.toFixed(4)));

function jump(dir) {                                      // go to previous / next keyframe
  const l = selected(); if (!l) return; const e = 0.5 / S.project.fps;
  const k = dir < 0 ? [...l.keys].reverse().find(k => k.t < S.time - e) : l.keys.find(k => k.t > S.time + e);
  if (k) seek(k.t);
}

function drawCurve() {                                    // tiny preview of the chosen easing curve
  const c = $('easePrev'), x = c.getContext('2d'), l = selected(), k = l && keyAt(l);
  const name = k ? k.ease || 'smooth' : $('easeSel').value, f = EASES[name] || EASES.smooth;
  const X = u => 4 + u * 72, Y = v => 36 - (v + 0.3) / 1.6 * 32;      // v from -0.3..1.3 fits overshoot
  x.clearRect(0, 0, 80, 40);
  x.strokeStyle = getComputedStyle(document.body).getPropertyValue('--border'); x.lineWidth = 1;
  x.strokeRect(X(0), Y(1), 72, Y(0) - Y(1));
  x.strokeStyle = getComputedStyle(document.body).getPropertyValue('--accent'); x.lineWidth = 2; x.beginPath();
  if (name === 'hold') { x.moveTo(X(0), Y(0)); x.lineTo(X(1), Y(0)); x.lineTo(X(1), Y(1)); }
  else for (let i = 0; i <= 40; i++) { const u = i / 40; i ? x.lineTo(X(u), Y(f(u))) : x.moveTo(X(u), Y(f(u))); }
  x.stroke();
}

export function initTweenTools() {
  // Same easing on every key of the layer
  $('btnEaseAll').onclick = edit(l => l.keys.forEach(k => k.ease = $('easeSel').value));

  // Nudge all keys one frame earlier/later. Use a different nudge on hair/tail layers for follow-through.
  $('btnNudgeL').onclick = edit(l => l.keys.forEach(k => k.t = clampT(k.t - 1 / S.project.fps)));
  $('btnNudgeR').onclick = edit(l => l.keys.forEach(k => k.t = clampT(k.t + 1 / S.project.fps)));

  // Reverse: play the layer's motion backwards (easings are flipped to match)
  $('btnRev').onclick = edit(l => {
    const ks = l.keys, n = ks.length, first = ks[0].t, last = ks[n - 1].t, eases = ks.map(k => k.ease || 'smooth');
    ks.forEach(k => k.t = first + last - k.t); ks.reverse();
    ks.forEach((k, j) => { if (j < n - 1) k.ease = eases[n - 2 - j]; });
  });

  // Ping-pong: A -> B -> A. Great for idle loops. Extends the clip if needed (max 90s).
  $('btnPing').onclick = edit(l => {
    const ks = l.keys, n = ks.length; if (n < 2) return alert('Need at least 2 keyframes.');
    const last = ks[n - 1].t, newLast = 2 * last - ks[0].t;
    if (newLast > 90) return alert('Not enough room (clips are limited to 90s).');
    if (newLast > S.project.duration) S.project.duration = Math.ceil(newLast);
    const eases = ks.map(k => k.ease || 'smooth'); ks[n - 1].ease = eases[n - 2];
    for (let i = n - 2; i >= 0; i--) ks.push({ ...ks[i], t: 2 * last - ks[i].t, ease: i > 0 ? eases[i - 1] : 'smooth' });
  });

  $('btnPrevKey').onclick = () => jump(-1);
  $('btnNextKey').onclick = () => jump(1);
  addEventListener('keydown', e => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === ',') jump(-1); if (e.key === '.') jump(1);
  });

  $('speedSel').onchange = e => S.speed = +e.target.value;         // preview speed (not used in exports)
  $('btnPath').onclick = e => { S.path = !S.path; e.target.classList.toggle('on', S.path); emit(); };

  $('easeSel').addEventListener('change', drawCurve);
  onTime(drawCurve); onChange(drawCurve);
}
