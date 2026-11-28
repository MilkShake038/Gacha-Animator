// HOME: project library + hash routing (#edit=<id> = editor, empty = home).
import { S, setProject, uid } from './state.js';
import { drawScene } from './canvas-animator.js';
import { dbPut, dbGet, dbAll, dbDel } from './storage.js';

const $ = id => document.getElementById(id);
let ui = {};                                             // callbacks from main.js (openExport)

function thumbnail() {                                   // 320x180 preview of frame 0
  const c = document.createElement('canvas'); c.width = 320; c.height = 180;
  const x = c.getContext('2d'); x.scale(1 / 3, 1 / 3); drawScene(x, 0);
  return c.toDataURL('image/jpeg', .7);
}

/** Save the current project into the browser library (creates an id the first time). */
export async function saveToBrowser() {
  if (!S.projectId) { S.projectId = uid(); history.replaceState(null, '', '#edit=' + S.projectId); }
  await dbPut({ id: S.projectId, name: S.project.name, updated: Date.now(), thumb: thumbnail(),
    data: JSON.parse(JSON.stringify(S.project)) });
}

async function showHome() {
  if (!$('editorView').hidden && S.projectId) await saveToBrowser();   // auto-save when leaving the editor
  $('editorView').hidden = true; $('homeView').hidden = false; renderHome();
}
async function openProject(id) {
  const rec = await dbGet(id);
  if (!rec) { location.hash = ''; return; }
  await setProject(rec.data); S.projectId = id;
  $('homeView').hidden = true; $('editorView').hidden = false;
}
async function newProject() {
  await setProject({}); S.projectId = uid(); await saveToBrowser();
  location.hash = 'edit=' + S.projectId;                 // triggers route() -> openProject
}

async function renderHome() {
  const q = $('homeSearch').value.trim().toLowerCase();
  const all = (await dbAll()).sort((a, b) => b.updated - a.updated);
  const shown = all.filter(r => r.name.toLowerCase().includes(q)), grid = $('homeGrid');
  grid.innerHTML = '';
  const add = document.createElement('article'); add.className = 'card new'; add.textContent = '＋ New project';
  add.onclick = newProject; grid.append(add);
  shown.forEach(r => {
    const d = document.createElement('article'); d.className = 'card';
    d.innerHTML = `<img alt=""><h4></h4><p class="hint"></p>
      <div class="row"><button data-a="edit" class="primary">✏️ Edit</button><button data-a="export">📥 Save to device</button><button data-a="del" title="Delete">🗑️</button></div>`;
    d.querySelector('img').src = r.thumb || '';
    d.querySelector('h4').textContent = r.name;
    d.querySelector('p').textContent = new Date(r.updated).toLocaleString();
    d.querySelector('[data-a=edit]').onclick = () => { location.hash = 'edit=' + r.id; };
    d.querySelector('[data-a=export]').onclick = async () => {   // load it in the background, show the export window
      await setProject(r.data); S.projectId = r.id; ui.openExport();
    };
    d.querySelector('[data-a=del]').onclick = async () => {
      if (confirm(`Delete “${r.name}”? This can’t be undone.`)) { await dbDel(r.id); renderHome(); }
    };
    grid.append(d);
  });
  $('homeEmpty').hidden = shown.length > 0;
  $('homeEmpty').textContent = all.length ? 'No projects match your search.' : 'No projects yet. Create your first one!';
}

function route() { const m = location.hash.match(/^#edit=(.+)$/); m ? openProject(m[1]) : showHome(); }

export function initHome(callbacks) {
  ui = callbacks;
  $('homeSearch').oninput = renderHome;
  $('btnNewProject').onclick = newProject;
  $('btnHome').onclick = () => { location.hash = ''; };
  addEventListener('hashchange', route); route();
}
