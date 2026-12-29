import { Square, Timer, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { discard, finishFeeding, toggleSide } from './actions'
import { KINDS, isActive, running, sideMs, sideName } from './kinds'
import { back, go } from './router'
import { save, toast, useStore } from './store'
import { MIN, clock, useNow } from './time'
import { Choice, Field, Note, Page, When } from './ui'
import type { Ev, Side } from './types'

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
  const [side, setSide] = useState<Side | 'both'>()
  const [note, setNote] = useState(ev?.note ?? '')
  const s = start ?? now, e = end ?? now
  const ready = !!ev || (!!side && e > s && e <= now + 10 * MIN)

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
    <Page kind="feeding" title={KINDS.feeding.label} footer={<>
      {ev && <button className="ghost" aria-label="Borrar" onClick={() => { discard(ev); back() }}><Trash2 /></button>}
      <button className="primary" disabled={!ready} onClick={done}>Guardar</button></>}>
      {!ev && <>
        <Field label="Inicio"><When value={start} onChange={setStart} /></Field>
        <Field label="Fin"><When value={end} onChange={setEnd} /></Field>
        <Field label="Pecho"><Choice<Side | 'both'> value={side} options={[['L', 'Izquierdo'], ['R', 'Derecho'], ['both', 'Ambos']]} onChange={setSide} /></Field>
        <p className="or">o iniciar un temporizador</p>
      </>}
      <SideTimers ev={ev} />
      <Note value={note} onChange={setNote} />
    </Page>
  )
}
