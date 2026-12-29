import { save, remove, toast } from './store'
import { running } from './kinds'
import type { Ev, Side } from './types'

/** Toca un lado: arranca, cambia de lado, o pausa si ya estaba corriendo ese. */
export function toggleSide(e: Ev | undefined, side: Side, startAt = Date.now()) {
  const now = Date.now()
  if (!e) {
    save({ type: 'feeding', started_at: new Date(startAt).toISOString(), ended_at: null, data: { segments: [{ side, start: startAt, end: null }] } })
    return
  }
  const was = running(e)
  const segments = (e.data.segments ?? []).map((s) => (s.end === null ? { ...s, end: Math.max(now, s.start) } : s))
  if (was !== side) segments.push({ side, start: now, end: null })
  save({ ...e, data: { ...e.data, segments } })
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
