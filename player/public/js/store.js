// 设置和歌单存在 localStorage，本地音乐文件存在 IndexedDB，都只在这台设备上。
export function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem('corona.' + key)) ?? fallback; } catch { return fallback; }
}
export function save(key, value) {
  try { localStorage.setItem('corona.' + key, JSON.stringify(value)); } catch { /* 无痕模式或空间满了 */ }
}
let db;
const open = () => (db ||= new Promise((ok, no) => {
  const r = indexedDB.open('corona', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('files');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
}));
const run = async (mode, f) => {
  const d = await open();
  return new Promise((ok, no) => {
    const t = d.transaction('files', mode), r = f(t.objectStore('files'));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => no(t.error);
  });
};
export const putFile = (id, v) => run('readwrite', (s) => s.put(v, id));
export const getFile = (id) => run('readonly', (s) => s.get(id));
export const dropFile = (id) => run('readwrite', (s) => s.delete(id));
