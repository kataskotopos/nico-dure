import { Square, Timer, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { canResume, discard, finishFeeding, moveEnd, moveStart, refit, resize, resume, toggleSide, type Closed } from './actions'
import { KINDS, isActive, running, sideMs, sideName } from './kinds'
import { LullabyButton } from './Lullaby'
import { back, go } from './router'
import { remove, save, toast, useStore } from './store'
import { MIN, clock, ms, useNow } from './time'
import { Choice, Field, Note, Page, When } from './ui'
import { PickTime } from './Wheel'
import type { Ev, EvData, Side } from './types'

export function SideTimers({ ev }: { ev?: Ev }) {
  const on = ev && running(ev)
  const now = useNow(on ? 1000 : 30_000)
  return (
    <div className="timers">
      {(['L', 'R'] as Side[]).map((s) => (
        <div key={s} className={'timer' + (on === s ? ' on' : '')}>
          <span className="timer-time">{clock(ev ? sideMs(ev, s, now) : 0)}</span>
          <button onClick={() => toggleSide(ev, s)} aria-label={`${sideName[s]}: ${on === s ? 'frenar' : on ? 'cambiar' : 'iniciar'}`}>
            {on === s ? <Square fill="currentColor" /> : <Timer />}{sideName[s]}
          </button>
        </div>
      ))}
    </div>
  )
}

export function FeedingPage() {
  const { events } = useStore()
  const ev = events.find((e) => e.type === 'feeding' && isActive(e))
  const now = useNow(10_000)
  const [start, setStart] = useState<number | null>(null)
  const [end, setEnd] = useState<number | null>(null)
  const [side, setSide] = useState<Side | 'both'>('L')
  const [note, setNote] = useState(ev?.note ?? '')
  const s = start ?? now, e = end ?? now
  const ready = !!ev || (e >= s && e <= now + 10 * MIN)
  // Con el temporizador en marcha los campos quedan en su lugar y muestran lo que va pasando
  const on = ev && running(ev), used = ev && (['L', 'R'] as Side[]).filter((x) => sideMs(ev, x, now) > 0 || on === x)
  const stop = ev?.data.segments?.at(-1)?.end ?? now

  const done = () => {
    if (ev) {
      const next = { ...ev, note }
      // Si está corriendo, guardar solo sale: la toma ya está guardada y sigue contando
      if (!running(ev)) finishFeeding(next, (id) => go('editar/' + id))
      else if (note !== (ev.note ?? '')) save(next)
    } else {
      const secs = Math.round((e - s) / 1000)
      save({
        type: 'feeding', started_at: new Date(s).toISOString(), ended_at: new Date(e).toISOString(), note,
        data: side === 'both' ? { both: secs } : side === 'L' ? { l: secs, last: 'L' } : { r: secs, last: 'R' },
      })
      toast('Toma guardada')
    }
    back()
  }
  return (
    <Page kind="feeding" title={KINDS.feeding.label} action={<LullabyButton />} footer={<>
      {ev && <button className="ghost" aria-label="Borrar" onClick={() => { discard(ev); back() }}><Trash2 /></button>}
      <button className="primary" disabled={!ready} onClick={done}>Guardar</button></>}>
      <Field label="Inicio">{ev
        ? <When value={ms(ev.started_at)} onChange={(t) => t !== null && moveStart(ev, t)} />
        : <When value={start} onChange={setStart} />}</Field>
      <Field label="Fin">{ev
        ? <When value={stop} text={on ? 'En curso' : undefined} onChange={(t) => t !== null && moveEnd(ev, t)} />
        : <When value={end} onChange={setEnd} />}</Field>
      <Field label="Pecho"><Choice<Side | 'both'> disabled={!!ev} value={used ? (used.length > 1 ? 'both' : used[0]) : side} options={[['L', 'Izquierdo'], ['R', 'Derecho'], ['both', 'Ambos']]} onChange={setSide} /></Field>
      <div className="timer-box">
        <p className="or">{ev ? 'Temporizador' : 'o iniciar un temporizador'}</p>
        <SideTimers ev={ev} />
      </div>
      <Note value={note} onChange={setNote} />
    </Page>
  )
}

/** Una toma ya cerrada: la misma pantalla que con el cronómetro, para corregirla */
export function FeedingEdit({ ev }: { ev: Ev }) {
  const { events } = useStore()
  const now = useNow(30_000)
  // `was` es desde dónde se corrige; inicio y final se aplican encima, así el orden en que se tocan no importa
  const [was, setWas] = useState<Closed>(() => ({ start: ms(ev.started_at), end: ms(ev.ended_at!), data: ev.data }))
  const [start, setStart] = useState(was.start), [end, setEnd] = useState(was.end)
  const [note, setNote] = useState(ev.note ?? '')
  const d = refit(was, start, end), total = (d.l ?? 0) + (d.r ?? 0) + (d.both ?? 0)
  const change = (data: EvData) => { const c = resize({ start, end, data: d }, data); setWas(c); setEnd(c.end) }
  const pick = (side: Side | 'both') => {
    const { l = 0, r = 0 } = ev.data, part = Math.round(total * l / (l + r || 1))
    if (side === 'L') change({ l: total, r: 0 })
    else if (side === 'R') change({ l: 0, r: total })
    else change(l && r ? { l: part, r: total - part, last: ev.data.last } : { both: total })
  }
  const problem = end < start || (end === start && total > 0) ? 'El final tiene que ser después del inicio' : Math.max(start, end) > now + 10 * MIN ? 'Esa hora todavía no pasó' : null
  const done = () => {
    save({ ...ev, started_at: new Date(start).toISOString(), ended_at: new Date(end).toISOString(), data: d, note })
    toast('Cambios guardados'); back()
  }
  const live = !problem && canResume(ev, events, now)
  const minutes = (key: 'l' | 'r' | 'both', label: string, className: string, text: ReactNode) => (
    <PickTime className={className} kind="minutes" label={label} value={(d[key] ?? 0) * 1000} onPick={(t) => change({ ...d, [key]: Math.round(t / 1000) })}>{text}</PickTime>
  )
  const time = (key: 'l' | 'r' | 'both', name: string) => (
    <div className={'timer' + (d[key] ? ' has' : '')} key={key}>
      {minutes(key, `${name}: corregir minutos`, 'timer-time', clock((d[key] ?? 0) * 1000))}
      {live && key !== 'both'
        ? <button aria-label={`${name}: seguir la toma`} onClick={() => resume(ev, { start, end, data: d }, key === 'l' ? 'L' : 'R', note)}><Timer />{name}</button>
        : minutes(key, `${name}: minutos`, '', <><Timer />{name}</>)}
    </div>
  )
  return (
    <Page kind="feeding" title={KINDS.feeding.label} footer={<>
      <button className="ghost" aria-label="Borrar" onClick={() => { remove(ev); back() }}><Trash2 /></button>
      <button className="primary" disabled={!!problem} onClick={done}>{problem ?? 'Guardar'}</button></>}>
      <Field label="Inicio"><When value={start} onChange={(t) => t !== null && setStart(t)} /></Field>
      <Field label="Fin"><When value={end} onChange={(t) => t !== null && setEnd(t)} /></Field>
      <Field label="Pecho"><Choice<Side | 'both'> value={d.both !== undefined || (d.l && d.r) ? 'both' : d.r ? 'R' : 'L'} options={[['L', 'Izquierdo'], ['R', 'Derecho'], ['both', 'Ambos']]} onChange={pick} /></Field>
      <div className="timer-box">
        <p className="or">{live ? 'Temporizador' : 'Duración'}</p>
        <div className="timers">{d.both !== undefined ? time('both', 'Ambos') : <>{time('l', sideName.L)}{time('r', sideName.R)}</>}</div>
      </div>
      <Note value={note} onChange={setNote} />
    </Page>
  )
}
