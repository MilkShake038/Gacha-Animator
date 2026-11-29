// MAIN: wires the UI (layers panel, inspector, modals, themes) to the state and the other modules.
import { initLayout } from './layout.js';
import { initTweenTools } from './tween-tools.js';
import { S, THEMES, images, uid, selected, onChange, onTime, emit, snapshot, undo, redo, setProject, setProp, addKey, delKey, getPose, keyAt, movePivot, isVisible, setParent, depth, EASE_LIST } from './state.js';
import './canvas-animator.js';
import { zoomAt, resetView } from './canvas-animator.js';
import { initTimeline, seek, stop } from './timeline.js';
import { supportedFormats, recordVideo, saveProjectJSON } from './exporter.js';
import { initHome, saveToBrowser } from './home.js';

const $ = id => document.getElementById(id);

// ---- Themes (saved in localStorage) ----
$('themeSel').innerHTML = THEMES.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
$('homeTheme').innerHTML = $('themeSel').innerHTML;
function setTheme(t) { document.documentElement.dataset.theme = t; $('themeSel').value = t; $('homeTheme').value = t; try { localStorage.setItem('gacha-theme', t); } catch {} emit(); }
$('themeSel').onchange = $('homeTheme').onchange = e => setTheme(e.target.value);
let saved = 'light'; try { saved = localStorage.getItem('gacha-theme') || 'light'; } catch {}

// ---- Layers panel ----
function renderLayers() {
  $('layerList').innerHTML = '';
  S.project.layers.forEach(l => {
    const li = document.createElement('li'); li.className = l.id === S.selectedId ? 'sel' : '';
    li.innerHTML = `<button title="Show/hide">${l.visible ? '👁️' : '🚫'}</button><button title="Lock">${l.locked ? '🔒' : '🔓'}</button><span title="Double-click to rename"></span>`;
    li.querySelector('span').textContent = (l.parent ? '↳ ' : '') + l.name; if (l.visible && !isVisible(l)) li.style.opacity = .5;   // hidden because a parent is hidden
    li.style.paddingLeft = 4 + depth(l) * 14 + 'px';
    const [eye, lock] = li.querySelectorAll('button');
    eye.onclick = e => { e.stopPropagation(); snapshot(); l.visible = !l.visible; emit(); };
    lock.onclick = e => { e.stopPropagation(); snapshot(); l.locked = !l.locked; emit(); };
    li.onclick = () => { if (S.selectedId !== l.id) { S.selectedId = l.id; emit(); } };
    li.ondblclick = () => {                                // inline rename
      const sp = li.querySelector('span'), inp = document.createElement('input'); inp.value = l.name; sp.replaceWith(inp); inp.focus(); inp.select();
      const done = ok => { if (ok && inp.value.trim()) { snapshot(); l.name = inp.value.trim(); } emit(); };
      inp.onblur = () => done(true);
      inp.onkeydown = ev => { if (ev.key === 'Enter') inp.blur(); if (ev.key === 'Escape') { inp.onblur = null; done(false); } };
    };
    $('layerList').append(li);
  });
  $('projName').value = S.project.name; $('fpsSel').value = S.project.fps; $('durIn').value = S.project.duration;
}
function addImage(file) {
  const fr = new FileReader();
  fr.onload = () => { const img = new Image(); img.onload = () => {
    snapshot(); const id = uid(); images[id] = img;
    S.project.layers.unshift({ id, name: file.name.replace(/\.\w+$/, ''), visible: true, locked: false, src: fr.result,
      base: { px: .5, py: .5, x: 480, y: 270, rotation: 0, scale: Math.min(1, 400 / Math.max(img.width, img.height)), opacity: 1 }, keys: [] });
    S.selectedId = id; emit();
  }; img.src = fr.result; };
  fr.readAsDataURL(file);
}
$('btnUpload').onclick = () => $('fileImg').click();
$('fileImg').onchange = e => { [...e.target.files].forEach(addImage); e.target.value = ''; };
function move(d) {
  const L = S.project.layers, i = L.findIndex(l => l.id === S.selectedId), j = i + d;
  if (i < 0 || j < 0 || j >= L.length) return; snapshot(); [L[i], L[j]] = [L[j], L[i]]; emit();
}
$('btnUp').onclick = () => move(-1); $('btnDown').onclick = () => move(1);
$('btnDelLayer').onclick = () => {
  const l = selected(); if (!l || !confirm('Remove this layer?')) return; snapshot();
  S.project.layers.filter(c => c.parent === l.id).forEach(c => setParent(c, null));   // children keep their place
  S.project.layers = S.project.layers.filter(x => x !== l); S.selectedId = null; emit();
};

// ---- Inspector ----
// Each folder = a heading + slider/number pairs. Both inputs share data-k, so one handler serves them all.
const GROUPS = [
  ['📍 Position', [['x', 'X', 0, 960, 1], ['y', 'Y', 0, 540, 1]], ''],
  ['🔄 Rotation', [['rotation', 'Angle °', -180, 180, 1]], ''],
  ['📏 Size', [['scale', 'Scale', 0.05, 4, 0.01]], ''],
  ['👻 Opacity', [['opacity', 'Opacity %', 0, 100, 1]], ''],
  ['⚓ Pivot', [['px', 'Pivot X', -0.5, 1.5, 0.01], ['py', 'Pivot Y', -0.5, 1.5, 0.01]],
    '<label class="hint"><input type="checkbox" id="pivAnim"> Animate pivot (this keyframe only)</label><p class="hint">Unlock with 📍 Edit Pivot above the stage.</p>']
];
$('fields').innerHTML = GROUPS.map(([title, rows, extra], gi) => `<details ${gi < 3 ? 'open' : ''}><summary>${title}</summary>` +
  rows.map(([k, n, min, max, st]) => `<div class="srow"><span>${n}</span>` +
    `<input type="range" data-k="${k}" min="${min}" max="${max}" step="${st}">` +
    `<input type="number" data-k="${k}" step="${st}"></div>`).join('') + extra + '</details>').join('');
$('fields').addEventListener('focusin', snapshot);
$('fields').addEventListener('input', e => {
  const l = selected(), k = e.target.dataset.k; if (!l || !k || e.target.value === '') return;
  let v = +e.target.value;
  if (k === 'opacity') setProp(l, k, v / 100);
  else if (k === 'px' || k === 'py') { const p = getPose(l, S.time); movePivot(l, k === 'px' ? v : p.px, k === 'py' ? v : p.py, !S.pivotAnim); }
  else setProp(l, k, v);
  emit();
});
$('easeSel').innerHTML = EASE_LIST.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
function renderInspector() {
  const l = selected(); $('selName').textContent = 'Selected: ' + (l ? l.name : '—');
  document.querySelectorAll('#fields input[data-k]').forEach(i => {
    i.disabled = !l || (/^p[xy]$/.test(i.dataset.k) && !S.pivotMode);   // pivot fields stay locked until Edit Pivot is on
    if (!l || document.activeElement === i) return;
    const k = i.dataset.k, p = getPose(l, S.time);
    i.value = k === 'opacity' ? Math.round(p.opacity * 100) : +p[k].toFixed(2);
  });
  const ps = $('parentSel'), html = '<option value="">None</option>' + S.project.layers.filter(x => x !== l).map(x => `<option value="${x.id}">${x.name.replace(/</g, '&lt;')}</option>`).join('');
  if (ps.dataset.h !== html) { ps.innerHTML = html; ps.dataset.h = html; }
  ps.disabled = !l; ps.value = l && l.parent || '';
  const k = l && keyAt(l); $('easeSel').disabled = !k; if (k) $('easeSel').value = k.ease || 'smooth';
}
$('parentSel').onchange = e => { const l = selected(); snapshot(); if (!setParent(l, e.target.value || null)) alert('A layer cannot be parented to its own child.'); emit(); };
$('easeSel').onchange = e => { const k = selected() && keyAt(selected()); if (k) { snapshot(); k.ease = e.target.value; emit(); } };
let clip = null;
$('btnCopy').onclick = () => { const l = selected(); if (l) clip = getPose(l, S.time); };
$('btnPaste').onclick = () => { const l = selected(); if (l && clip) { snapshot(); Object.assign(addKey(l), clip); emit(); } };
$('btnSeam').onclick = () => {                              // make the last pose equal the first so loops don't jump
  const l = selected(); if (!l || !l.keys.length) return alert('Add keyframes first.'); snapshot();
  const d = S.project.duration, p = getPose(l, 0); l.keys = l.keys.filter(k => k.t < d - 0.01); l.keys.push({ t: d, ...p, ease: 'smooth' }); emit();
};
onChange(renderLayers); onTime(renderInspector);
$('btnAddKey').onclick = () => { const l = selected(); if (l) { snapshot(); addKey(l); emit(); } };
$('btnDelKey').onclick = () => { const l = selected(); if (l) { snapshot(); delKey(l); emit(); } };

// ---- Presets ----
const PRESETS = {
  bob: l => { const b = getPose(l, 0); return [0, 1, 2].map(t => ({ t, ...b, y: b.y - (t === 1 ? 12 : 0) })); },
  tilt: l => { const b = getPose(l, 0); return [[0, 0], [.75, -8], [1.5, 8], [2.25, 0]].map(([t, r]) => ({ t, ...b, rotation: r })); }
};
document.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => {
  const l = selected(); if (!l) return alert('Pick a layer first.');
  snapshot(); l.keys = PRESETS[b.dataset.preset](l); emit();
});

// ---- Top bar, canvas toolbar, modals ----
$('projName').oninput = e => S.project.name = e.target.value;
$('btnUndo').onclick = undo; $('btnRedo').onclick = redo;
const saveMenu = $('saveMenu');
$('btnSave').onclick = e => { e.stopPropagation(); saveMenu.hidden = !saveMenu.hidden; };
addEventListener('click', () => saveMenu.hidden = true);          // click anywhere else closes it
$('saveBrowser').onclick = async () => {
  await saveToBrowser(); const b = $('btnSave'); b.textContent = '✅ Saved';
  setTimeout(() => b.textContent = '💾 Save ▾', 1500);
};
$('saveDevice').onclick = () => openExport();
$('btnLoad').onclick = () => $('fileLoad').click();
$('fileLoad').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;

  try {
    await setProject(JSON.parse(await file.text()));
    S.projectId = null; await saveToBrowser();   // gives it an id so it appears on the homepage
  } catch {
    alert('That file is not a valid Gacha Animator project.');
  }

  e.target.value = '';
};
$('btnPivot').onclick = e => { S.pivotMode = !S.pivotMode; e.target.classList.toggle('on', S.pivotMode); $('stage').style.cursor = S.pivotMode ? 'crosshair' : ''; emit(); };
$('pivAnim').onchange = e => S.pivotAnim = e.target.checked;
$('btnOnion').onclick = e => { S.onion = !S.onion; e.target.classList.toggle('on', S.onion); emit(); };
$('btnGrid').onclick = e => { S.grid = !S.grid; e.target.classList.toggle('on', S.grid); emit(); };
$('btnZoomIn').onclick = () => zoomAt(1.2); $('btnZoomOut').onclick = () => zoomAt(1 / 1.2); $('btnZoomReset').onclick = resetView;
$('btnGuide').onclick = () => $('guideDlg').showModal();
$('expClose').onclick = () => $('exportDlg').close();
function openExport() {
  const fmts = supportedFormats();
  $('expFmt').innerHTML = fmts.map(f => `<option value="${f[0]}" data-ext="${f[2]}">${f[1]}</option>`).join('')
    + '<option value="json">Project JSON backup</option>';
  $('expQual').disabled = false; $('expLen').value = S.project.duration;
  $('expStatus').textContent = fmts.length ? '' : 'This browser can’t record video, so only the JSON backup is available.';
  $('exportDlg').showModal();
}
$('btnExport').onclick = openExport;
$('expFmt').onchange = () => $('expQual').disabled = $('expFmt').value === 'json';
$('expStart').onclick = async () => {
  const o = $('expFmt').selectedOptions[0], st = $('expStatus'); if (!o) return;
  if (o.value === 'json') { saveProjectJSON(); st.textContent = 'Project JSON saved.'; return; }
  const secs = Math.min(90, Math.max(1, +$('expLen').value || 5));
  stop(); $('expStart').disabled = true; $('expBar').hidden = false;
  try { await recordVideo({ seconds: secs, mime: o.value, ext: o.dataset.ext, quality: $('expQual').value }, m => st.textContent = m, v => $('expBar').value = v); }
  catch (err) { st.textContent = '⚠️ ' + err.message; }
  $('expStart').disabled = false; $('expBar').hidden = true;
};
addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); redo(); }
  if (e.code === 'Space') { e.preventDefault(); $('btnPlay').click(); }
  if (e.key === 'ArrowLeft') seek(S.time - 1 / S.project.fps);           // step one frame
  if (e.key === 'ArrowRight') seek(S.time + 1 / S.project.fps);
  if (e.key === 'k' && selected()) $('btnAddKey').click();
});

initTimeline(); setTheme(saved);
initHome({ openExport });
initLayout(); initTweenTools();
