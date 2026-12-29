import { Play, Square, Trash2 } from 'lucide-react'
import { discard, finishFeeding, toggleSide } from './actions'
import { KINDS, isActive, lastSide, running, sideMs, sideName } from './kinds'
import { back, go, replace } from './router'
import { useStore } from './store'
import { clock, useNow } from './time'
import { Page } from './ui'
import type { Ev, Side } from './types'

export function SideButtons({ ev, last }: { ev?: Ev; last?: Side }) {
  const on = ev && running(ev)
  const now = useNow(on ? 1000 : 30_000)
  return (
    <div className="sides">
      {(['L', 'R'] as Side[]).map((s) => (
        <button key={s} className={'side' + (on === s ? ' on' : '')} onClick={() => toggleSide(ev, s)}
          aria-label={`${sideName[s]}: ${on === s ? 'frenar' : on ? 'cambiar' : 'iniciar'}`}>
          <span className="side-name">{sideName[s]}</span>
          <span className="side-time">{clock(ev ? sideMs(ev, s, now) : 0)}</span>
          <span className="side-hint">{on === s ? <Square /> : <Play />}{!ev && last === s && 'Último'}</span>
        </button>
      ))}
    </div>
  )
}

export function FeedingPage() {
  const { events } = useStore()
  const ev = events.find((e) => e.type === 'feeding' && isActive(e))
  const prev = events.find((e) => e.type === 'feeding' && !isActive(e))
  // Si está corriendo, guardar solo sale: la toma ya está guardada y sigue contando
  const done = () => {
    if (ev && !running(ev)) finishFeeding(ev, (id) => go('editar/' + id))
    back()
  }
  return (
    <Page kind="feeding" title={KINDS.feeding.label} footer={<>
      {ev && <button className="ghost" aria-label="Borrar" onClick={() => { discard(ev); back() }}><Trash2 /></button>}
      <button className="primary" disabled={!ev} onClick={done}>Guardar</button></>}>
      <SideButtons ev={ev} last={prev && lastSide(prev)} />
      {!ev && <button className="chip center" onClick={() => replace('nuevo/feeding')}>Cargar a mano</button>}
    </Page>
  )
}
