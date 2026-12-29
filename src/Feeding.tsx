import { Pause, Play } from 'lucide-react'
import { useState } from 'react'
import { discard, finishFeeding, toggleSide } from './actions'
import { KINDS, isActive, lastSide, running, sideMs, sideName } from './kinds'
import { back, go, replace } from './router'
import { useStore } from './store'
import { HOUR, MIN, ago, clock, hhmm, ms, useNow } from './time'
import { Page } from './ui'
import type { Ev, Side } from './types'

export function SideButtons({ ev, last, startAt }: { ev?: Ev; last?: Side; startAt?: () => number }) {
  const now = useNow(ev && running(ev) ? 1000 : 30_000)
  const on = ev && running(ev)
  return (
    <div className="sides">
      {(['L', 'R'] as Side[]).map((s) => {
        const t = ev ? sideMs(ev, s, now) : 0
        const hint = on === s ? 'Pausar' : on ? 'Cambiar a este' : ev ? (t ? 'Seguir' : 'Empezar') : last === s ? 'Último usado' : 'Empezar'
        return (
          <button key={s} className={'side' + (on === s ? ' on' : '')} aria-label={`${sideName[s]}: ${hint}`} onClick={() => toggleSide(ev, s, startAt?.())}>
            <span className="side-name">{sideName[s]}</span>
            <span className="side-time">{clock(t)}</span>
            <span className="side-hint">{on === s ? <Pause /> : <Play />}{hint}</span>
          </button>
        )
      })}
    </div>
  )
}

export function FeedingPage() {
  const { events } = useStore()
  const ev = events.find((e) => e.type === 'feeding' && isActive(e))
  const prev = events.find((e) => e.type === 'feeding' && !isActive(e))
  const now = useNow(1000)
  const [offset, setOffset] = useState(0)
  const last = prev && lastSide(prev)
  const total = ev ? sideMs(ev, 'L', now) + sideMs(ev, 'R', now) : 0
  const long = ev && now - ms(ev.started_at) > 2 * HOUR

  return (
    <Page kind="feeding" title={KINDS.feeding.label} footer={ev
      ? <><button className="ghost" onClick={() => { discard(ev); back() }}>Descartar</button>
          <button className="primary" onClick={() => { finishFeeding(ev, (id) => go('editar/' + id)); back() }}>Terminar y guardar</button></>
      : undefined}>
      <div className="total">
        <strong>{clock(total)}</strong>
        <span>{ev ? `Empezó ${hhmm(ev.started_at)}${ev.created_by_name ? ` · ${ev.created_by_name}` : ''}` : prev ? `Última toma ${ago(ms(prev.ended_at ?? prev.started_at), now)}` : 'Tocá un lado para empezar'}</span>
      </div>
      <SideButtons ev={ev} last={last} startAt={() => Date.now() - offset * MIN} />
      {long && <p className="warn">Empezó hace más de 2 horas. Si quedó prendido, terminá la toma y tocá “Corregir” para poner los minutos reales.</p>}
      {ev
        ? <p className="help">Tocá el otro lado para cambiar. Tocá el mismo para pausar. Podés cerrar la app: el tiempo sigue contando y se ve en los otros teléfonos.</p>
        : <>
            <div className="chips center-row">
              {[0, 2, 5, 10].map((m) => <button key={m} className="chip" aria-pressed={offset === m} onClick={() => setOffset(m)}>{m ? `Hace ${m} min` : 'Empieza ahora'}</button>)}
            </div>
            <button className="chip center" onClick={() => replace('nuevo/feeding')}>Cargar una toma que ya terminó</button>
          </>}
    </Page>
  )
}
