// STATE: the single source of truth. Every other file reads/writes through here.
export const stage = { w: 960, h: 540 };               // stage size in pixels
export const images = {};                              // layerId -> HTMLImageElement (not saved in JSON)
export const THEMES = [['light','Default Light'],['dark','Default Dark'],['pastel','Pastel'],
  ['aesthetic','Aesthetic'],['leafy','Leafy / Greeny Cool'],['midnight','Midnight Studio']];

export const S = { project: blank(), selectedId: null, time: 0, playing: false,
  onion: false, grid: true, pivotMode: false, pivotAnim: false, view: { zoom: 1, x: 0, y: 0 } };

function blank() { return { name: 'Untitled Rig', fps: 24, duration: 5, loop: true, layers: [] }; }
export const uid = () => 'l' + Math.random().toString(36).slice(2, 9);
export const selected = () => S.project.layers.find(l => l.id === S.selectedId) || null;

// Two kinds of updates: emit() = structure changed (rebuild panels), emitTime() = only playhead moved.
const changeFns = [], timeFns = [];
export const onChange = f => changeFns.push(f);
export const onTime = f => timeFns.push(f);
export const emitTime = () => timeFns.forEach(f => f());
export const emit = () => { changeFns.forEach(f => f()); emitTime(); };

// ---- Animation maths ----
const PROPS = ['x', 'y', 'rotation', 'scale', 'opacity', 'px', 'py'];   // px/py = pivot, now animatable
// Easing curves: each keyframe stores the curve used for the motion FROM it TO the next key.
const bounce = u => { const n = 7.5625, d = 2.75;
  return u < 1 / d ? n * u * u : u < 2 / d ? n * (u -= 1.5 / d) * u + .75 : u < 2.5 / d ? n * (u -= 2.25 / d) * u + .9375 : n * (u -= 2.625 / d) * u + .984375; };
const elastic = u => u === 0 || u === 1 ? u : Math.pow(2, -10 * u) * Math.sin((u * 10 - .75) * (2 * Math.PI / 3)) + 1;
export const EASES = { smooth: u => u * u * (3 - 2 * u), linear: u => u, in: u => u * u, out: u => 1 - (1 - u) * (1 - u),
  sine: u => -(Math.cos(Math.PI * u) - 1) / 2,
  cubic: u => u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2,
  back: u => { const c = 1.70158; u -= 1; return u * u * ((c + 1) * u + c) + 1; },
  anticipate: u => { const c = 1.70158; return u * u * ((c + 1) * u - c); },     // pulls back, then goes
  elastic, bounce, hold: () => 0 };
export const EASE_LIST = [['smooth','Smooth'],['linear','Linear'],['in','Ease in'],['out','Ease out'],['sine','Sine in-out'],
  ['cubic','Strong in-out'],['back','Overshoot'],['anticipate','Anticipate'],['elastic','Elastic'],['bounce','Bounce'],['hold','Hold (step)']];
/** Pose of a layer at time t: tween between the two surrounding keyframes. */
export function getPose(l, t) {
  const k = l.keys;
  if (!k.length) return { ...l.base };
  if (t <= k[0].t) return pick(k[0]);
  if (t >= k[k.length - 1].t) return pick(k[k.length - 1]);
  let i = 0; while (k[i + 1].t <= t) i++;
  const u = (EASES[k[i].ease] || EASES.smooth)((t - k[i].t) / (k[i + 1].t - k[i].t)), p = {};
  PROPS.forEach(n => p[n] = k[i][n] + (k[i + 1][n] - k[i][n]) * u);
  p.opacity = Math.min(1, Math.max(0, p.opacity));   // overshoot curves must not break opacity
  return p;
}
const pick = k => Object.fromEntries(PROPS.map(n => [n, k[n]]));
export const keyAt = (l, t = S.time) => l.keys.find(k => Math.abs(k.t - t) < 0.5 / S.project.fps);

export function addKey(l, t = S.time) {
  let k = keyAt(l, t);
  if (!k) { k = { t, ...getPose(l, t), ease: 'smooth' }; l.keys.push(k); l.keys.sort((a, b) => a.t - b.t); }
  return k;
}
export function delKey(l) { l.keys = l.keys.filter(k => k !== keyAt(l)); }

/** Change one property. With keyframes it edits/creates a key at the playhead (auto-key). */
export function setProp(l, name, v) {
  if (!l.keys.length) l.base[name] = v; else addKey(l)[name] = v;
}

// ---- Undo / redo (whole-project snapshots; simple and beginner friendly) ----
let undoS = [], redoS = [];
export function snapshot() { undoS.push(JSON.stringify(S.project)); if (undoS.length > 50) undoS.shift(); redoS = []; }
export function undo() { if (undoS.length) { redoS.push(JSON.stringify(S.project)); restore(undoS.pop()); } }
export function redo() { if (redoS.length) { undoS.push(JSON.stringify(S.project)); restore(redoS.pop()); } }
function restore(json) { S.project = JSON.parse(json); S.project.layers.forEach(migrate); loadImages().then(emit); }
/** Older projects stored the pivot on the layer; move it into base + keyframes. */
function migrate(l) { const b = l.base; if (b.px === undefined) { b.px = l.px ?? .5; b.py = l.py ?? .5; }
  l.keys.forEach(k => { if (k.px === undefined) { k.px = b.px; k.py = b.py; } if (!k.ease) k.ease = 'smooth'; }); delete l.px; delete l.py; l.parent ??= null; }

/** Load a project object (from JSON) and decode every layer image. */
export function setProject(p) { S.project = { ...blank(), ...p }; S.project.layers.forEach(migrate); S.selectedId = null; S.time = 0; undoS = []; redoS = []; return loadImages().then(emit); }
export function loadImages() {
  return Promise.all(S.project.layers.filter(l => !images[l.id]).map(l => new Promise(res => {
    const img = new Image(); img.onload = () => { images[l.id] = img; res(); }; img.onerror = res; img.src = l.src;
  })));
}

// ---- Rigging: parent/child. A child's x/y/rotation/scale are relative to its parent's pivot. ----
export const byId = id => S.project.layers.find(l => l.id === id);
/** Full stage transform of a layer at time t (parent chain included). */
export function worldMatrix(l, t, d = 0) {
  const p = getPose(l, t), m = new DOMMatrix().translate(p.x, p.y).rotate(p.rotation).scale(p.scale), par = l.parent && d < 30 && byId(l.parent);
  return par ? worldMatrix(par, t, d + 1).multiply(m) : m;
}
export function parentMatrix(l, t) { const par = l.parent && byId(l.parent); return par ? worldMatrix(par, t) : new DOMMatrix(); }
export function worldOpacity(l, t, d = 0) {
  const o = getPose(l, t).opacity, par = l.parent && d < 30 && byId(l.parent); return par ? o * worldOpacity(par, t, d + 1) : o;
}
export const depth = l => { let n = 0, a = l.parent && byId(l.parent); while (a && n < 30) { n++; a = a.parent && byId(a.parent); } return n; };
/** Re-parent without the layer jumping: converts its stage position into the new parent's space. */
export function setParent(l, pid) {
  for (let a = pid && byId(pid), n = 0; a && n < 50; a = a.parent && byId(a.parent), n++) if (a === l) return false;   // no loops
  const times = l.keys.length ? l.keys.map(k => k.t) : [S.time], worlds = times.map(t => worldMatrix(l, t));
  l.parent = pid || null;
  times.forEach((t, i) => {
    const m = parentMatrix(l, t).inverse().multiply(worlds[i]), o = l.keys.length ? l.keys[i] : l.base;
    o.x = m.e; o.y = m.f; o.rotation = Math.atan2(m.b, m.a) * 180 / Math.PI; o.scale = Math.hypot(m.a, m.b);
  });
  return true;
}

/** A layer is shown only if it AND all its parents are visible (hiding a parent hides its children). */
export function isVisible(l, d = 0) { const par = l.parent && d < 30 && byId(l.parent); return l.visible && (!par || isVisible(par, d + 1)); }

/** Move a layer's pivot to (nx, ny) (0..1 of the image) WITHOUT the image moving on screen.
 *  all=true  -> change the setup pivot: base + every keyframe.
 *  all=false -> change only the keyframe at the playhead (animated pivot). */
export function movePivot(l, nx, ny, all) {
  const img = images[l.id]; if (!img) return;
  const objs = all ? l.keys.map(k => [k, k.t]) : [[l.keys.length ? addKey(l) : l.base, S.time]];
  if (all && !l.keys.length) objs.push([l.base, S.time]);
  const olds = objs.map(([, t]) => ({ m: worldMatrix(l, t), p: parentMatrix(l, t) }));   // measure first, then change
  objs.forEach(([o], i) => {
    const w = olds[i].m.transformPoint(new DOMPoint((nx - o.px) * img.width, (ny - o.py) * img.height));
    const r = olds[i].p.inverse().transformPoint(w);                                      // compensate position
    o.x = r.x; o.y = r.y; o.px = nx; o.py = ny;
  });
  if (all && l.keys.length) { l.base.px = nx; l.base.py = ny; }
}
