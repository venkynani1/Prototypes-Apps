// Data layer: Firestore when configured, otherwise a browser-only demo store.
// API (collection names are flat; Firestore nests them under games/{GAME_ID}/):
//   listen(col, cb) / listenDoc(col, id, cb) -> unsubscribe
//   get(col, id), set(col, id, data, merge?), add(col, data), update(col, id, patch), del(col, id)
//   transact(async tx => { await tx.get(col,id); tx.set(...); tx.update(...) })
//   inc(n), union(...values) sentinels for update()

const env = import.meta.env
export const GAME_ID = env.VITE_GAME_ID || 'hexaware-shadow-hunt'
export const isDemo = !env.VITE_FIREBASE_PROJECT_ID

export const inc = (n) => ({ __op: 'inc', n })
export const union = (...v) => ({ __op: 'union', v })

export let store = null

export async function initStore() {
  if (store) return store
  store = isDemo ? createLocalStore() : await createFirebaseStore()
  return store
}

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

function clean(obj) {
  // Firestore rejects undefined values
  if (Array.isArray(obj)) return obj.map(clean)
  if (obj && typeof obj === 'object' && !obj.__op) {
    const out = {}
    for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = clean(v)
    return out
  }
  return obj
}

/* ---------------- Demo store (localStorage, syncs across tabs) ---------------- */
function createLocalStore() {
  const KEY = 'sh_demo_db_v1'
  const load = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} }
  }
  let db = load()
  const subs = new Set()
  const notify = () => subs.forEach((f) => f())
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(db)) } catch (e) { console.warn('Demo storage full', e) }
    notify()
  }
  window.addEventListener('storage', (e) => { if (e.key === KEY) { db = load(); notify() } })

  const col = (c) => (db[c] ||= {})
  const apply = (cur, patch) => {
    const out = { ...(cur || {}) }
    for (const [k, v] of Object.entries(patch)) {
      if (v && v.__op === 'inc') out[k] = (out[k] || 0) + v.n
      else if (v && v.__op === 'union') out[k] = [...new Set([...(out[k] || []), ...v.v])]
      else out[k] = v
    }
    return out
  }
  const snapshotCol = (c) => Object.entries(col(c)).map(([id, d]) => ({ id, ...d }))

  const api = {
    listen(c, cb) {
      const f = () => cb(snapshotCol(c))
      subs.add(f); f()
      return () => subs.delete(f)
    },
    listenRecent(c, field, n, cb) {
      const f = () => cb(snapshotCol(c).sort((a, b) => (b[field] || 0) - (a[field] || 0)).slice(0, n))
      subs.add(f); f()
      return () => subs.delete(f)
    },
    listenDoc(c, id, cb) {
      const f = () => { const d = col(c)[id]; cb(d ? { id, ...d } : null) }
      subs.add(f); f()
      return () => subs.delete(f)
    },
    async get(c, id) { db = load(); const d = col(c)[id]; return d ? { id, ...d } : null },
    async list(c) { db = load(); return snapshotCol(c) },
    async set(c, id, data, merge = false) {
      db = load(); col(c)[id] = merge ? apply(col(c)[id], clean(data)) : apply({}, clean(data)); save()
    },
    async add(c, data) { const id = newId(); await api.set(c, id, data); return id },
    async update(c, id, patch) {
      db = load(); if (!col(c)[id]) throw new Error('Not found'); col(c)[id] = apply(col(c)[id], clean(patch)); save()
    },
    async del(c, id) { db = load(); delete col(c)[id]; save() },
    async transact(fn) {
      db = load()
      const tx = {
        get: async (c, id) => { const d = col(c)[id]; return d ? { id, ...structuredClone(d) } : null },
        set: (c, id, data, merge = false) => { col(c)[id] = merge ? apply(col(c)[id], clean(data)) : apply({}, clean(data)) },
        update: (c, id, patch) => { col(c)[id] = apply(col(c)[id], clean(patch)) },
      }
      const r = await fn(tx)
      save()
      return r
    },
  }
  return api
}

/* ---------------- Firestore store ---------------- */
async function createFirebaseStore() {
  const { initializeApp } = await import('firebase/app')
  const fs = await import('firebase/firestore')
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  })
  const db = fs.getFirestore(app)
  const colRef = (c) => fs.collection(db, 'games', GAME_ID, c)
  const docRef = (c, id) => fs.doc(db, 'games', GAME_ID, c, id)
  const conv = (patch) => {
    const out = {}
    for (const [k, v] of Object.entries(clean(patch))) {
      if (v && v.__op === 'inc') out[k] = fs.increment(v.n)
      else if (v && v.__op === 'union') out[k] = fs.arrayUnion(...v.v)
      else out[k] = v
    }
    return out
  }

  const api = {
    listen(c, cb) {
      return fs.onSnapshot(colRef(c), (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
        (e) => console.error('listen', c, e))
    },
    listenRecent(c, field, n, cb) {
      const q = fs.query(colRef(c), fs.orderBy(field, 'desc'), fs.limit(n))
      return fs.onSnapshot(q, (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), (e) => console.error('listenRecent', c, e))
    },
    listenDoc(c, id, cb) {
      return fs.onSnapshot(docRef(c, id), (d) => cb(d.exists() ? { id: d.id, ...d.data() } : null),
        (e) => console.error('listenDoc', c, e))
    },
    async get(c, id) { const d = await fs.getDoc(docRef(c, id)); return d.exists() ? { id, ...d.data() } : null },
    async list(c) { const s = await fs.getDocs(colRef(c)); return s.docs.map((d) => ({ id: d.id, ...d.data() })) },
    async set(c, id, data, merge = false) { await fs.setDoc(docRef(c, id), conv(data), { merge }) },
    async add(c, data) { const id = newId(); await fs.setDoc(docRef(c, id), conv(data)); return id },
    async update(c, id, patch) { await fs.updateDoc(docRef(c, id), conv(patch)) },
    async del(c, id) { await fs.deleteDoc(docRef(c, id)) },
    async transact(fn) {
      return fs.runTransaction(db, async (t) => {
        const tx = {
          get: async (c, id) => { const d = await t.get(docRef(c, id)); return d.exists() ? { id, ...d.data() } : null },
          set: (c, id, data, merge = false) => t.set(docRef(c, id), conv(data), { merge }),
          update: (c, id, patch) => t.update(docRef(c, id), conv(patch)),
        }
        return fn(tx)
      })
    },
  }
  return api
}
