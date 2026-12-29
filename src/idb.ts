// Clave/valor mínimo sobre IndexedDB. Si falla (modo privado), se sigue sin caché.
const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open('bebe', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('kv')
  r.onsuccess = () => res(r.result)
  r.onerror = () => rej(r.error)
})
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  try {
    const db = await open()
    return await new Promise<T>((res, rej) => {
      const r = f(db.transaction('kv', mode).objectStore('kv'))
      r.onsuccess = () => { res(r.result as T); db.close() }
      r.onerror = () => { rej(r.error); db.close() }
    })
  } catch { return undefined }
}
export const idbGet = <T,>(k: string) => run<T>('readonly', (s) => s.get(k))
export const idbSet = (k: string, v: unknown) => run('readwrite', (s) => s.put(v, k))
export const idbClear = () => run('readwrite', (s) => s.clear())
