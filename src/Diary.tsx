import { Fragment, useEffect, useRef, useState } from 'react'
import { ALL, KINDS, isActive } from './kinds'
import { Fab, Row, dayTotal } from './Home'
import { replace } from './router'
import { useStore } from './store'
import { dayKey, dayName, dur, fromKey, hhmm, ms, useNow } from './time'
import { Page } from './ui'
import type { Ev, Kind } from './types'

/** Registros sobre una línea vertical, con la hora a la izquierda. `gaps`: tiempo entre uno y el anterior. */
export function Timeline({ events, now, gaps }: { events: Ev[]; now: number; gaps?: Map<string, number> }) {
  return (
    <ol className="timeline">
      {events.map((e) => (
        <Fragment key={e.id}>
          <li className={'c-' + KINDS[e.type].color}><time>{hhmm(e.started_at)}</time><Row e={e} now={now} /></li>
          {gaps?.has(e.id) && <li className="gap"><span /><span>{dur(gaps.get(e.id)!)}</span></li>}
        </Fragment>
      ))}
    </ol>
  )
}

export function Diary({ filter = '' }: { filter?: string }) {
  const { events } = useStore()
  const now = useNow(30_000)
  const kinds = filter.split(',').filter((k) => k in KINDS) as Kind[]
  const [limit, setLimit] = useState(60)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => setLimit(60), [filter])
  useEffect(() => {
    const o = new IntersectionObserver((x) => { if (x[0].isIntersecting) setLimit((l) => l + 60) }, { rootMargin: '800px' })
    if (end.current) o.observe(end.current)
    return () => o.disconnect()
  }, [filter, limit])

  const all = events.filter((e) => !isActive(e) && (!kinds.length || kinds.includes(e.type)))
  const list = all.slice(0, limit)
  const gaps = new Map<string, number>()
  if (kinds.length === 1) list.forEach((e, i) => {
    const prev = all[i + 1]
    if (prev) gaps.set(e.id, Math.max(0, ms(e.started_at) - ms(prev.ended_at ?? prev.started_at)))
  })
  const days = group(list)
  const toggle = (k: Kind) => replace('diario/' + (kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k]).join(','))

  return (
    <Page title="Diario" sub={
      <div className="more">
        {ALL.map((k) => <button key={k} className={'mini c-' + (kinds.includes(k) ? KINDS[k].color : 'gray')} aria-pressed={kinds.includes(k)} onClick={() => toggle(k)}><span className="icon">{KINDS[k].icon}</span>{KINDS[k].label}</button>)}
      </div>}>
      {[...days].map(([key, evs]) => (
        <section key={key} className="day-group">
          <div className="list-head"><h2>{dayName(fromKey(key), now)}</h2>
            {kinds.length === 1 && <span>{dayTotal(kinds[0], events.filter((e) => e.type === kinds[0] && dayKey(ms(e.started_at)) === key), now)}</span>}</div>
          <Timeline events={evs} now={now} gaps={gaps} />
        </section>
      ))}
      {!list.length && <p className="empty">Sin registros</p>}
      {all.length > limit && <div ref={end} />}
      <Fab kind={kinds.length === 1 ? kinds[0] : undefined} />
    </Page>
  )
}
const group = (list: Ev[]) => {
  const m = new Map<string, Ev[]>()
  for (const e of list) { const k = dayKey(ms(e.started_at)); m.set(k, [...(m.get(k) ?? []), e]) }
  return m
}
