import { Check } from 'lucide-react'
import { useState } from 'react'
import { remove, save, toast, updateFamily, useStore } from './store'
import { dayStart, hhmm, ms } from './time'
import { Field } from './ui'
import type { DailyItem, Ev } from './types'

const key = (s?: string) => s?.trim().toLocaleLowerCase('es')

/** Tarjetas para marcar lo que se da todos los días. Cada día arrancan sin marcar */
export function DailyCards({ now }: { now: number }) {
  const { events, profile } = useStore()
  const items = (profile!.family.daily ?? []).filter((d) => d.on)
  if (!items.length) return null
  const today = dayStart(now).getTime(), given = events.filter((e) => e.type === 'med' && ms(e.started_at) >= today)
  const toggle = (name: string, e?: Ev) => {
    if (e) return remove(e)
    const at = new Date().toISOString()
    save({ type: 'med', started_at: at, ended_at: at, data: { name, daily: true } })
  }
  return (
    <div className="daily c-teal">
      {items.map(({ name }) => {
        const e = given.find((x) => key(x.data.name) === key(name))
        return (
          <button key={name} role="checkbox" aria-checked={!!e} onClick={() => toggle(name, e)}>
            <i>{e && <Check />}</i>
            <span><strong>{name}</strong>{e && <small>{[e.created_by_name, hhmm(e.started_at)].filter(Boolean).join(' · ')}</small>}</span>
          </button>
        )
      })}
    </div>
  )
}

export function DailySettings() {
  const { profile } = useStore()
  const saved = profile!.family.daily ?? []
  const [list, setList] = useState<DailyItem[]>(saved)
  const commit = (next: DailyItem[]) => {
    const clean = next.map((d) => ({ ...d, name: d.name.trim() })).filter((d, i, a) => d.name && a.findIndex((x) => key(x.name) === key(d.name)) === i)
    setList(clean)
    if (JSON.stringify(clean) !== JSON.stringify(saved)) updateFamily({ daily: clean }).catch(() => { setList(saved); toast('No se pudo. Revisá la conexión.') })
  }
  const put = (i: number, p: Partial<DailyItem>) => list.map((d, k) => (k === i ? { ...d, ...p } : d))
  return (
    <Field label="Para marcar todos los días">
      {list.map((d, i) => (
        <div key={i} className="daily-row">
          <input className="input" aria-label={`Recordatorio diario ${i + 1}`} placeholder="Por ejemplo: hierro" maxLength={40} enterKeyHint="done" autoFocus={!d.name} value={d.name}
            onChange={(e) => setList(put(i, { name: e.target.value }))} onBlur={() => commit(list)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
          <button className="switch" role="switch" aria-checked={d.on} aria-label={`Mostrar ${d.name}`} onClick={() => commit(put(i, { on: !d.on }))}><i /></button>
        </div>
      ))}
      {list.length < 6 && list.every((d) => d.name) && <button className="chip center" onClick={() => setList([...list, { name: '', on: true }])}>+ Agregar</button>}
    </Field>
  )
}
