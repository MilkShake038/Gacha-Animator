// STORAGE: tiny IndexedDB wrapper. One record per project: {id, name, updated, thumb, data}
const DB = 'gacha-animator', STORE = 'projects';
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req.result); t.onerror = t.onabort = () => rej(t.error);
  });
};
export const dbPut = rec => tx('readwrite', s => s.put(rec));
export const dbGet = id => tx('readonly', s => s.get(id));
export const dbAll = () => tx('readonly', s => s.getAll());
export const dbDel = id => tx('readwrite', s => s.delete(id));