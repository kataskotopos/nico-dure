import { save, remove, toast } from './store'
import { running } from './kinds'
import type { Ev, EvData, Side } from './types'

/** Toca un lado: arranca, cambia de lado, o pausa si ya estaba corriendo ese. */
export function toggleSide(e: Ev | undefined, side: Side) {
  const now = Date.now()
  if (!e) {
    save({ type: 'feeding', started_at: new Date(now).toISOString(), ended_at: null, data: { segments: [{ side, start: now, end: null }] } })
    return
  }
  const was = running(e)
  const segments = (e.data.segments ?? []).map((s) => (s.end === null ? { ...s, end: Math.max(now, s.start) } : s))
  if (was !== side) segments.push({ side, start: now, end: null })
  save({ ...e, data: { ...e.data, segments } })
}

/** Corrige el inicio de una toma con el cronómetro en marcha: el primer tramo se estira o se acorta con él */
export function moveStart(e: Ev, to: number) {
  const now = Date.now(), t = Math.min(to, now), all = e.data.segments ?? []
  const segments = all.filter((s) => (s.end ?? Infinity) > t)
  if (all.length && !segments.length) return toast('El inicio tiene que ser antes del final')
  if (segments.length) segments[0] = { ...segments[0], start: t }
  save({ ...e, started_at: new Date(t).toISOString(), data: { ...e.data, segments } })
}

/** Corrige el final: si estaba corriendo, la frena a esa hora */
export function moveEnd(e: Ev, to: number) {
  const t = Math.min(to, Date.now()), segments = (e.data.segments ?? []).filter((s) => s.start < t)
  if (!segments.length) return toast('El final tiene que ser después del inicio')
  segments.push({ ...segments.pop()!, end: t })
  save({ ...e, data: { ...e.data, segments } })
}

export interface Closed { start: number; end: number; data: EvData }
const secs = (d: EvData) => (d.l ?? 0) + (d.r ?? 0) + (d.both ?? 0)

/** Una toma cerrada con otro inicio u otro final: lo que se agrega o se saca va al pecho de esa punta.
 *  Correrla entera no cambia cuánto duró, y al acortarla primero se descuentan las pausas. */
export function refit(was: Closed, start: number, end: number): EvData {
  const d = { ...was.data }, span = Math.max(0, Math.round((end - start) / 1000)), grow = span - Math.round((was.end - was.start) / 1000)
  const lastKey = d.both !== undefined ? 'both' : d.l && d.r ? (d.last === 'L' ? 'l' : 'r') : d.l ? 'l' : 'r'
  const firstKey = d.both !== undefined ? 'both' : d.l && d.r ? (lastKey === 'l' ? 'r' : 'l') : lastKey
  const before = Math.max(0, Math.round((was.start - start) / 1000)), after = Math.max(0, Math.round((end - was.end) / 1000))
  if (grow > 0) {
    const head = Math.min(before, after ? before : grow)
    d[firstKey] = (d[firstKey] ?? 0) + head
    d[lastKey] = (d[lastKey] ?? 0) + grow - head
  } else if (grow < 0) {
    let extra = Math.max(0, secs(d) - span)
    for (const k of start > was.start && end >= was.end ? [firstKey, lastKey] as const : [lastKey, firstKey] as const) {
      const cut = Math.min(extra, d[k] ?? 0)
      d[k] = (d[k] ?? 0) - cut; extra -= cut
    }
  }
  return d
}

/** Cambia cuánto fue de cada lado; si no entra entre el inicio y el final, corre el final */
export function resize(c: Closed, data: EvData): Closed {
  if (data.both === undefined && !(data.l && data.r)) data = { ...data, last: data.l ? 'L' : 'R' }
  return { start: c.start, end: Math.max(c.end, c.start + secs(data) * 1000), data }
}

/** Se puede seguir una toma guardada si es la última, terminó hace poco y se sabe cuánto fue de cada lado */
export const canResume = (e: Ev, events: Ev[], now: number) =>
  e.data.both === undefined && !!e.ended_at && now - Date.parse(e.ended_at) < 2 * 3_600_000
  && !events.some((x) => x.type === 'feeding' && x.id !== e.id && (!x.ended_at || x.started_at > e.started_at))

/** Vuelve a poner en marcha una toma guardada: conserva lo de cada lado y lo que pasó en el medio queda como pausa */
export function resume(e: Ev, c: Closed, side: Side, note: string) {
  const now = Date.now(), { l = 0, r = 0, last } = c.data, end = Math.min(c.end, now)
  const tail: Side = l && r ? last ?? 'R' : l ? 'L' : 'R', head: Side = tail === 'L' ? 'R' : 'L'
  const len = (s: Side) => (s === 'L' ? l : r) * 1000
  const segments = [{ side: head, start: c.start, end: c.start + len(head) }, { side: tail, start: end - len(tail), end }].filter((s) => s.end > s.start)
  save({ ...e, started_at: new Date(c.start).toISOString(), ended_at: null, note, data: { segments: [...segments, { side, start: now, end: null }] } })
}

export function finishFeeding(e: Ev, edit: (id: string) => void) {
  const now = Date.now()
  const segs = (e.data.segments ?? []).map((s) => ({ ...s, end: s.end ?? Math.max(now, s.start) }))
  const total = (side: Side) => Math.round(segs.filter((s) => s.side === side).reduce((a, s) => a + s.end - s.start, 0) / 1000)
  const end = Math.max(Date.parse(e.started_at), ...segs.map((s) => s.end))
  save({ ...e, ended_at: new Date(end).toISOString(), data: { l: total('L'), r: total('R'), last: segs.at(-1)?.side } })
  toast('Toma guardada', { label: 'Corregir', run: () => edit(e.id) })
}

export function discard(e: Ev) { remove(e) }

export function wakeUp(e: Ev, edit: (id: string) => void) {
  save({ ...e, ended_at: new Date(Math.max(Date.now(), Date.parse(e.started_at))).toISOString() })
  toast('Siesta guardada', { label: 'Corregir', run: () => edit(e.id) })
}
