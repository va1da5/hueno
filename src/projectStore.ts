// The current project in IndexedDB: photo blob, settings and guide in separate records,
// so a slider change rewrites only the small settings record.
// shortcut: one project only, upgrade to keyed projects when users want several paintings at once.

const STORE = 'project'

let db: Promise<IDBDatabase> | undefined
const open = () => (db ??= new Promise((resolve, reject) => {
  const req = indexedDB.open('hueno', 1)
  req.onupgradeneeded = () => req.result.createObjectStore(STORE)
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
}))

export async function readProject(): Promise<Record<string, unknown>> {
  const d = await open()
  return new Promise((resolve, reject) => {
    const store = d.transaction(STORE).objectStore(STORE)
    const out: Record<string, unknown> = {}
    const keys = store.getAllKeys()
    const values = store.getAll()
    values.onsuccess = () => {
      (keys.result as string[]).forEach((k, i) => (out[k] = values.result[i]))
      resolve(out)
    }
    values.onerror = () => reject(values.error)
  })
}

/** Rejects if storage is full or blocked. */
export async function writeProject(key: 'photo' | 'settings' | 'guide' | 'layers', value: unknown): Promise<void> {
  const d = await open()
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(value, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
