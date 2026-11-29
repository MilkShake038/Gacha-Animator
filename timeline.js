// TIMELINE: playback clock, scrubber and the keyframe diamonds (◆) with tween bars (===).
import { S, emit, emitTime, onChange, onTime, snapshot } from './state.js';

let PPS = 80;                                          // pixels per second
const $ = id => document.getElementById(id);
let last = 0, kd = null;                                 // kd = keyframe currently being dragged

export function seek(t) {
  const d = S.project.duration;
  S.time = Math.max(0, Math.min(d, Math.round(t * S.project.fps) / S.project.fps)); emitTime();
}
export function play() {
  if (S.time >= S.project.duration) S.time = 0;
  S.playing = true; last = performance.now(); $('btnPlay').textContent = '⏸️ Pause'; requestAnimationFrame(tick);
}
export function pause() { S.playing = false; $('btnPlay').textContent = '▶️ Play'; }
export function stop() { pause(); seek(0); }

function tick(now) {
  if (!S.playing) return;
   S.time += (now - last) / 1000 * (S.speed || 1); last = now;
  if (S.time >= S.project.duration) { if (S.project.loop) S.time %= S.project.duration; else { S.time = S.project.duration; pause(); } }
  emitTime(); requestAnimationFrame(tick);
}

function renderTracks() {
  const w = S.project.duration * PPS + 40, inner = $('tlInner');
  inner.style.width = 110 + w + 'px';
  let h = `<div class="tl-row tl-ruler"><div class="tl-name">Layer</div><div class="tl-lane" data-lane style="width:${w}px">`;
  for (let s = 0; s <= S.project.duration; s += S.project.duration > 20 ? 5 : 0.5) h += `<span class="tick" style="left:${s * PPS}px">${s}s</span>`;
  h += '</div></div>';
  S.project.layers.forEach(l => {
    h += `<div class="tl-row ${l.id === S.selectedId ? 'sel' : ''}" data-id="${l.id}"><div class="tl-name">${l.name.replace(/</g, '&lt;')}</div><div class="tl-lane" data-lane style="width:${w}px">`;
    l.keys.forEach((k, i) => {
      if (i) h += `<i class="tl-span${l.keys[i - 1].ease === 'hold' ? ' hold' : ''}" style="left:${l.keys[i - 1].t * PPS}px;width:${(k.t - l.keys[i - 1].t) * PPS}px"></i>`;
      h += `<b class="tl-key" data-t="${k.t}" style="left:${k.t * PPS}px"></b>`;
    });
    h += '</div></div>';
  });
  inner.innerHTML = h + '<div id="playhead"></div>';
  updateHead();
}
function updateHead() {
  const ph = $('playhead'); if (ph) ph.style.left = 110 + S.time * PPS + 'px';
  $('scrub').max = S.project.duration; $('scrub').value = S.time;
  $('timeLabel').textContent = `${S.time.toFixed(2)}s / ${S.project.duration.toFixed(2)}s`;
}

export function initTimeline() {
  onChange(renderTracks); onTime(updateHead);
  $('btnPlay').onclick = () => S.playing ? pause() : play();
  $('btnStop').onclick = stop;
  $('btnLoop').onclick = e => { S.project.loop = !S.project.loop; e.target.classList.toggle('on', S.project.loop); };
  $('scrub').oninput = e => { pause(); seek(+e.target.value); };
  $('fpsSel').onchange = e => { S.project.fps = +e.target.value; };
  $('durIn').onchange = e => { S.project.duration = Math.min(90, Math.max(1, +e.target.value || 5)); e.target.value = S.project.duration; emit(); };
  $('tlInner').addEventListener('pointerdown', e => {   // click lane = scrub; click diamond = jump to it
    const lane = e.target.closest('[data-lane]'); if (!lane) return;
    const row = e.target.closest('.tl-row'); if (row && row.dataset.id) { S.selectedId = row.dataset.id; emit(); }
    const r = $('tlInner').getBoundingClientRect(); pause();
    if (e.target.classList.contains('tl-key')) {         // grab a diamond: drag left/right to retime it
      const l = S.project.layers.find(x => x.id === row.dataset.id), k = l.keys.find(x => x.t === +e.target.dataset.t);
      snapshot(); kd = { l, k }; seek(k.t); return;
    }
    seek(e.target.dataset.t ? +e.target.dataset.t : (e.clientX - r.left - 110) / PPS);
  });
  $('tlZoom').oninput = e => { PPS = +e.target.value; renderTracks(); };   // zoom the time ruler
}

addEventListener('pointermove', e => {
  if (!kd) return; const r = $('tlInner').getBoundingClientRect(), fps = S.project.fps;
  kd.k.t = Math.max(0, Math.min(S.project.duration, Math.round((e.clientX - r.left - 110) / PPS * fps) / fps));
  kd.l.keys.sort((a, b) => a.t - b.t); S.time = kd.k.t; emit();
});
addEventListener('pointerup', () => { kd = null; });
