import { useSyncExternalStore } from 'react'
import { backend } from './backend'
import { feedMs, running } from './kinds'
import { toast } from './store'
import { HOUR, MIN, dayStart, ms } from './time'
import type { AlertPrefs, Ev, Member } from './types'

// Las preferencias son de este teléfono. Lo que no se tocó vale según el rol:
// prendido para la familia, apagado para quien cuida (igual que en la base).
export type Push = 'on' | 'off' | 'install' | 'denied' | 'none'
interface State { prefs: AlertPrefs; push: Push; dismissed: string[] }

const EMPTY: AlertPrefs = { feed: null, feed_hours: 3, feed_from: 'teta', agenda: null, med: null }
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d } catch { return d } }
let state: State = { prefs: { ...EMPTY, ...read('avisos', {}) }, push: 'off', dismissed: read<string[]>('avisos-vistos', []) }
const subs = new Set<() => void>()
const set = (s: Partial<State>) => { state = { ...state, ...s }; subs.forEach((f) => f()) }
export const useAlerts = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)

export const feedOn = (p: AlertPrefs, me: Member) => p.feed ?? me.role === 'admin'
export const medOn = (p: AlertPrefs, me: Member) => p.med ?? me.role === 'admin'
export const agendaOn = (p: AlertPrefs, me: Member) => p.agenda ?? me.role === 'admin'

let saving: ReturnType<typeof setTimeout> | undefined
export function setPrefs(p: Partial<AlertPrefs>) {
  const before = state.prefs
  set({ prefs: { ...before, ...p } })
  clearTimeout(saving)
  saving = setTimeout(() => {
    saving = undefined
    backend.saveAlertPrefs(state.prefs).then(
      () => localStorage.setItem('avisos', JSON.stringify(state.prefs)),
      () => { set({ prefs: { ...EMPTY, ...read('avisos', {}) } }); toast('No se pudo guardar. Revisá la conexión.') })
  }, 400)
}

export function dismiss(key: string) {
  const dismissed = [...state.dismissed, key].slice(-60)
  localStorage.setItem('avisos-vistos', JSON.stringify(dismissed))
  set({ dismissed })
}

const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null

/** Al abrir: trae las preferencias y renueva la suscripción, que el teléfono puede cambiar sola */
export async function loadAlerts() {
  try {
    if (!saving) {
      const prefs = { ...EMPTY, ...(await backend.alertPrefs()) }
      if (!saving) { localStorage.setItem('avisos', JSON.stringify(prefs)); set({ prefs }) }
    }
  } catch { /* sin conexión: valen las guardadas */ }
  if (backend.demo) return
  if (!supported()) return set({ push: ios && !installed() ? 'install' : 'none' })
  if (Notification.permission === 'denied') return set({ push: 'denied' })
  const sub = Notification.permission === 'granted' ? await current() : null
  if (!sub) return set({ push: 'off' })
  set({ push: 'on' })
  await backend.savePush(sub).catch(() => {})
}

const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

export async function pushOn() {
  // El permiso tiene que pedirse apenas se toca el botón, antes de cualquier espera
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') { set({ push: permission === 'denied' ? 'denied' : 'off' }); return }
  try {
    const key = await backend.pushKey()
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
    await backend.savePush(sub)
    set({ push: 'on' })
    if (!await backend.testPush()) toast('Quedaron prendidas, pero la de prueba no salió.')
  } catch (e) { console.error(e); set({ push: 'off' }); toast('No se pudieron prender. Probá de nuevo.') }
}

export async function pushOff() {
  try {
    const sub = await current()
    if (sub) { await backend.dropPush(sub.endpoint); await sub.unsubscribe() }
    set({ push: 'off' })
  } catch { toast('No se pudo. Revisá la conexión.') }
}

/** Al salir de la familia en este teléfono */
export async function forgetAlerts() {
  if (supported()) await current().then((s) => s?.unsubscribe()).catch(() => {})
  localStorage.removeItem('avisos'); localStorage.removeItem('avisos-vistos')
  set({ prefs: EMPTY, push: 'off', dismissed: [] })
}

/** Última toma terminada; null si hay una con el cronómetro andando. Misma cuenta que alerts_due en la base. */
export function lastMeal(events: Ev[], from: AlertPrefs['feed_from'], now: number) {
  const e = events.find((x) => ms(x.started_at) <= now && (x.type === 'feeding' || (from === 'toma' && x.type === 'bottle')))
  if (!e || (!e.ended_at && (running(e) || !feedMs(e, now)))) return null
  return { id: e.id, at: e.ended_at ? ms(e.ended_at) : e.data.segments!.at(-1)!.end! }
}

export interface Notice { key: string; kind: 'toma' | 'med' | 'turno' | 'vacuna'; evs?: Ev[]; since?: number }

export function notices(events: Ev[], agenda: Ev[], me: Member, { prefs: p, dismissed }: State, now: number): Notice[] {
  const out: Notice[] = []
  if (feedOn(p, me)) {
    const l = lastMeal(events, p.feed_from, now)
    if (l && now - l.at >= p.feed_hours * HOUR && now - l.at < 12 * HOUR + p.feed_hours * HOUR) out.push({ key: 'toma:' + l.id, kind: 'toma', since: l.at })
  }
  if (medOn(p, me)) {
    const names = new Set<string>()
    for (const e of events) {
      if (now - ms(e.started_at) > 48 * HOUR) break // vienen del más nuevo al más viejo
      const name = e.type === 'med' && e.data.name?.trim().toLowerCase()
      if (!name || names.has(name)) continue // cuenta solo la última de cada remedio
      names.add(name)
      const due = ms(e.started_at) + (e.data.every ?? 0) * HOUR
      if (e.data.every && now >= due && now < due + 12 * HOUR) out.push({ key: 'med:' + e.id, kind: 'med', evs: [e], since: ms(e.started_at) })
    }
  }
  if (agendaOn(p, me)) for (const e of agenda) {
    if (e.data.done) continue
    const at = ms(e.started_at), remind = e.data.remind ?? []
    // Cada anticipación vencida es un aviso nuevo: cerrar el del día antes no tapa el de 2 horas antes
    const passed = remind.filter((m) => now >= at - m * MIN)
    const over = e.type === 'turno' ? now > at + HOUR : false
    if (!passed.length || over) continue
    // Las vacunas del mismo día van juntas, y las atrasadas también
    const late = e.type === 'vacuna' && at < dayStart(now).getTime()
    const key = late ? 'atrasadas' : `${e.type === 'vacuna' ? 'vacunas' : e.id}:${at}:${Math.min(...passed)}`
    const same = out.find((n) => n.key === key)
    if (same) same.evs!.push(e); else out.push({ key, kind: e.type as 'turno' | 'vacuna', evs: [e] })
  }
  // Si se suma otra atrasada, el aviso vuelve aunque se haya cerrado
  for (const n of out) if (n.key === 'atrasadas') n.key += ':' + n.evs!.map((e) => e.id).sort().join()
  return out.filter((n) => !dismissed.includes(n.key))
}
