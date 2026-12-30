import { useSyncExternalStore } from 'react'
import { backend } from './backend'
import { idbGet, idbSet, idbClear } from './idb'
import { KINDS } from './kinds'
import type { Ev, EvData, Family, Kind, Profile } from './types'

// Cada carga se ve al instante y va a una cola guardada en el teléfono (outbox).
// La cola se vacía contra el servidor apenas hay conexión. El id lo genera el
// teléfono, así que reintentar nunca duplica un registro.

export interface State {
  ready: boolean
  profile: Profile | null
  events: Ev[] // vigentes, del más nuevo al más viejo
  agenda: Ev[] // turnos y vacunas, mismo orden
  questions: Ev[] // para la pediatra, mismo orden
  pending: number
  online: boolean
  problem: boolean // el servidor rechazó algo de la cola
  toast: { text: string; action?: { label: string; run(): void }; key: number } | null
}

let server = new Map<string, Ev>()
let outbox: Record<string, Ev> = JSON.parse(localStorage.getItem('outbox') ?? '{}')
let cursor: string | null = null
let state: State = {
  ready: false,
  profile: JSON.parse(localStorage.getItem('profile') ?? 'null'),
  events: [], agenda: [], questions: [], pending: Object.keys(outbox).length, online: true, problem: false, toast: null,
}
const subs = new Set<() => void>()
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()) }
export const useStore = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)

function rebuild() {
  const merged = new Map(server)
  for (const e of Object.values(outbox)) merged.set(e.id, e)
  const all = [...merged.values()].filter((e) => !e.deleted_at && e.type in KINDS) // un tipo más nuevo que esta versión no la rompe
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
  const planned = (e: Ev) => e.type === 'turno' || e.type === 'vacuna'
  set({ events: all.filter((e) => !planned(e) && !e.data.ask), agenda: all.filter(planned), questions: all.filter((e) => !!e.data.ask), pending: Object.keys(outbox).length })
}
const saveOutbox = () => localStorage.setItem('outbox', JSON.stringify(outbox))

let saveTimer: ReturnType<typeof setTimeout> | undefined
function saveCache() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    if (state.profile) void idbSet('cache', { family: state.profile.family.id, cursor, events: [...server.values()] })
  }, 500)
}

function accept(rows: Ev[]) {
  for (const r of rows) {
    const cur = server.get(r.id)
    if (!cur || Date.parse(r.updated_at) >= Date.parse(cur.updated_at)) server.set(r.id, r)
  }
}

let toastTimer: ReturnType<typeof setTimeout> | undefined
export function toast(text: string, action?: { label: string; run(): void }) {
  clearTimeout(toastTimer)
  set({ toast: { text, action, key: Date.now() } })
  toastTimer = setTimeout(() => set({ toast: null }), action ? 6000 : 3000)
}
export const closeToast = () => set({ toast: null })

/** Error del servidor (con código) y no de la conexión */
const isRejection = (e: unknown) => {
  const x = e as { code?: string }
  return !!x?.code && !/^(PGRST[03]|57|08|53)/.test(x.code)
}

let flushing: Promise<void> | null = null
function flush(): Promise<void> {
  return (flushing ??= (async () => {
    await null // si no, con la cola vacía termina antes de asignarse `flushing` y queda trabado
    let problem = false
    const tried = new Map<string, Ev>()
    try {
      for (;;) {
        const e = Object.values(outbox).find((x) => tried.get(x.id) !== x)
        if (!e) break
        tried.set(e.id, e)
        try {
          const saved = await backend.push(e)
          accept([saved])
          if (outbox[e.id] === e) { delete outbox[e.id]; saveOutbox() }
        } catch (err) {
          if (!isRejection(err)) throw err
          console.error('Registro rechazado', err)
          problem = true
        }
      }
      set({ online: true, problem })
    } catch { set({ online: false }) } finally {
      flushing = null
      rebuild(); saveCache()
    }
  })())
}

let syncing: Promise<void> | null = null
let again = false
export function sync(): Promise<void> {
  if (syncing) { again = true; return syncing }
  return (syncing = (async () => {
    try {
      const profile = await backend.profile()
      if (!profile) { if (state.profile) await forget(); return }
      localStorage.setItem('profile', JSON.stringify(profile))
      set({ profile })
      const mine = Object.entries(outbox).filter(([, e]) => e.family_id === profile.family.id)
      if (mine.length !== Object.keys(outbox).length) { outbox = Object.fromEntries(mine); saveOutbox() }
      await flush()
      // 2 minutos de solape: cubre escrituras que se confirmaron fuera de orden
      const since = cursor && new Date(Date.parse(cursor) - 120_000).toISOString()
      const rows = await backend.pull(since)
      accept(rows)
      if (rows.length) cursor = rows.reduce((m, r) => (Date.parse(r.updated_at) > Date.parse(m) ? r.updated_at : m), cursor ?? rows[0].updated_at)
      rebuild(); saveCache()
      set({ online: true })
    } catch (e) {
      console.warn('Sin sincronizar', e)
      set({ online: false })
    } finally {
      syncing = null
      set({ ready: true })
      if (again) { again = false; void sync() }
    }
  })())
}

/** Lo que falte enviar se conserva: si vuelve a entrar a la misma familia, se sube. */
async function forget(dropOutbox = false) {
  unsubscribe?.(); unsubscribe = undefined
  clearTimeout(saveTimer)
  server = new Map(); cursor = null
  if (dropOutbox) { outbox = {}; localStorage.removeItem('outbox') }
  localStorage.removeItem('profile')
  await idbClear()
  rebuild()
  set({ profile: null, problem: false })
}

let unsubscribe: (() => void) | undefined
function connect() {
  if (!state.profile || unsubscribe) return
  unsubscribe = backend.subscribe(state.profile.family.id, {
    onEvent: (e) => { accept([e]); rebuild(); saveCache() },
    onChange: () => void sync(),
  })
}

let started = false
export async function start() {
  if (started) return
  started = true
  const cache = await idbGet<{ family: string; cursor: string | null; events: Ev[] }>('cache')
  if (cache && state.profile && cache.family === state.profile.family.id) {
    server = new Map(cache.events.map((e) => [e.id, e])); cursor = cache.cursor
  }
  rebuild()
  if (state.profile) set({ ready: true })
  const wake = () => { if (document.visibilityState === 'visible' && state.profile) void sync() }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', wake)
  window.addEventListener('offline', () => set({ online: false }))
  setInterval(wake, 45_000) // red de seguridad si se cae el tiempo real
  await sync()
  connect()
}

export async function join(code: string, name: string) {
  await backend.join(code, name)
  await sync()
  if (!state.profile) throw new Error('sin perfil')
  connect()
}
export async function leave() { await backend.leave(); await forget(true) }
export async function updateFamily(patch: Partial<Family>) {
  if (!state.profile) return
  await backend.updateFamily(state.profile.family.id, patch)
  await sync()
}

export interface Draft { id?: string; type: Kind; started_at: string; ended_at: string | null; data: EvData; note?: string | null }

export function save(d: Draft): Ev {
  const p = state.profile!
  const prev = [...state.events, ...state.agenda, ...state.questions].find((e) => e.id === d.id)
  const e: Ev = {
    id: d.id ?? crypto.randomUUID(), family_id: p.family.id, type: d.type,
    started_at: d.started_at, ended_at: d.ended_at, data: d.data,
    note: d.note === undefined ? prev?.note ?? null : d.note?.trim() || null,
    created_by_name: prev?.created_by_name ?? p.me.name, updated_by_name: p.me.name,
    updated_at: new Date().toISOString(), deleted_at: null,
  }
  enqueue(e)
  return e
}
function enqueue(e: Ev) {
  outbox = { ...outbox, [e.id]: e }
  saveOutbox(); rebuild()
  // Si ya hay un envío en curso, al terminar se vuelve a pasar por lo que falte
  const run = flushing
  void (run ? run.then(flush) : flush())
}
/** Carga en bloque. Con `replace` borra antes todo lo que no venga en el archivo. */
export async function importAll(items: (Draft & { id: string })[], replace: boolean) {
  const p = state.profile!, now = new Date().toISOString()
  await flush()
  if (Object.keys(outbox).length) throw new Error('hay registros sin enviar')
  const ids = new Set(items.map((i) => i.id))
  const rows: Ev[] = items.map((i) => ({ ...i, note: i.note ?? null, family_id: p.family.id, created_by_name: '', updated_by_name: '', updated_at: now, deleted_at: null }))
  if (replace) for (const e of state.events) if (!ids.has(e.id)) rows.push({ ...e, deleted_at: now })
  await backend.pushMany(rows)
  await sync()
}

export function remove(e: Ev) {
  enqueue({ ...e, deleted_at: new Date().toISOString() })
  toast('Registro borrado', { label: 'Deshacer', run: () => enqueue({ ...e, deleted_at: null }) })
}
