import { House, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { go } from './router'
import { useStore } from './store'
import { HOUR, MIN, dur, hhmm, ms } from './time'
import { feedMs } from './kinds'
import type { Ev, Member } from './types'

// "Mientras no estabas": si pasaron varias horas sin abrir la app, resume lo que cargaron los demás.
// Es de este teléfono. Se va al cerrarlo o a la hora de haber vuelto.
const GAP = 4 * HOUR, STAY = HOUR
const read = (k: string) => Number(localStorage.getItem(k)) || 0
const pref = () => localStorage.getItem('ausente')
export const awayOn = (me: Member) => (pref() ? pref() === 'si' : me.role === 'admin')
export const setAway = (on: boolean) => localStorage.setItem('ausente', on ? 'si' : 'no')

function arrive() {
  const now = Date.now(), seen = read('visto')
  if (seen && now - seen >= GAP) { localStorage.setItem('ausente-desde', String(seen)); localStorage.setItem('ausente-hasta', String(now)) }
  localStorage.setItem('visto', String(now))
}
const span = () => { const to = read('ausente-hasta'); return to && Date.now() - to < STAY ? { from: read('ausente-desde'), to } : null }
arrive()

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
function summary(list: Ev[], now: number) {
  const of = (k: Ev['type']) => list.filter((e) => e.type === k)
  const ml = of('bottle').reduce((a, e) => a + (e.data.ml ?? 0), 0), slept = of('sleep').reduce((a, e) => a + (e.ended_at ? ms(e.ended_at) - ms(e.started_at) : 0), 0)
  const fed = of('feeding').reduce((a, e) => a + feedMs(e, now), 0)
  const rest = list.filter((e) => !['bottle', 'sleep', 'feeding', 'diaper', 'med'].includes(e.type)).length
  return [
    of('feeding').length && count(of('feeding').length, 'toma', 'tomas') + (fed ? ` (${dur(fed)})` : ''),
    of('bottle').length && count(of('bottle').length, 'biberón', 'biberones') + (ml ? ` (${ml} ml)` : ''),
    of('diaper').length && count(of('diaper').length, 'pañal', 'pañales'),
    of('sleep').length && count(of('sleep').length, 'siesta', 'siestas') + (slept ? ` (${dur(slept)})` : ''),
    ...of('med').map((e) => `${e.data.name} ${hhmm(e.started_at)}`),
    rest && count(rest, 'registro más', 'registros más'),
  ].filter(Boolean).join(', ')
}

export function Away({ now }: { now: number }) {
  const { events, profile } = useStore()
  const [s, setS] = useState(span)
  useEffect(() => {
    const seen = () => { if (document.visibilityState === 'visible') { arrive(); setS(span()) } else localStorage.setItem('visto', String(Date.now())) }
    document.addEventListener('visibilitychange', seen)
    const i = setInterval(() => { if (document.visibilityState === 'visible') localStorage.setItem('visto', String(Date.now())) }, MIN)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', seen) }
  }, [])
  const me = profile!.me
  if (!s || now - s.to >= STAY || !awayOn(me)) return null
  const mine = me.name.trim().toLocaleLowerCase('es')
  const list = events.filter((e) => ms(e.started_at) >= s.from && ms(e.started_at) <= s.to && e.created_by_name && !e.data.imported && e.created_by_name.trim().toLocaleLowerCase('es') !== mine)
  if (!list.length) return null
  const who = [...new Set(list.map((e) => e.created_by_name.trim()))]
  return (
    <div className="notice away c-blue" role="status">
      <button onClick={() => go('diario')}><House /><span><strong>Mientras no estabas</strong><small>{new Intl.ListFormat('es').format(who)}: {summary(list, now)}</small></span></button>
      <button aria-label="Cerrar resumen" onClick={() => { localStorage.removeItem('ausente-hasta'); setS(null) }}><X /></button>
    </div>
  )
}
