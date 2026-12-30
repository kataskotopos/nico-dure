import { Check, Plus, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { KINDS, feedMs, num } from './kinds'
import { replace } from './router'
import { remove, save, useStore } from './store'
import { HOUR, addDays, dayKey, dayStart, dur, ms, useNow } from './time'
import { Item } from './Agenda'
import { Choice, Page, SectionTabs } from './ui'
import type { Ev, Kind } from './types'

const DAY = 24 * HOUR
const isPed = (e: Ev) => e.type === 'turno' && /pediatra/i.test(e.data.name ?? '')
const date = (t: number | string) => new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })
const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Lo habitual: la mitad central de los días, para que uno raro o mal anotado no lo cambie */
function usual(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b), lo = s[Math.floor((s.length - 1) / 4)], hi = s[Math.ceil((s.length - 1) * 0.75)]
  return lo === hi ? `${lo}` : `Entre ${lo} y ${hi}`
}

const Group = ({ kind, title, children }: { kind: Kind; title: string; children: ReactNode }) => (
  <section className={'sum-group c-' + KINDS[kind].color}><h3><i className="mini-icon">{KINDS[kind].icon}</i>{title}</h3>{children}</section>
)
const Line = ({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) => (
  <div className="sum"><span>{label}</span><p><strong>{value}</strong>{sub && <small>{sub}</small>}</p></div>
)

/** Días completos entre `from` y hoy (sin contar hoy), salteando los que no tienen nada anotado */
function daily(events: Ev[], from: number, today: number) {
  const days = new Map<string, Ev[]>()
  for (const e of events) {
    const t = ms(e.started_at)
    if (t < from || t >= today) continue
    const k = dayKey(t); days.set(k, [...(days.get(k) ?? []), e])
  }
  return [...days.values()].filter((l) => l.some((e) => e.type === 'feeding' || e.type === 'bottle' || e.type === 'diaper'))
}

function Averages({ days, now }: { days: Ev[][]; now: number }) {
  const pick = (f: (e: Ev) => boolean) => days.map((l) => l.filter(f))
  const counts = (l: Ev[][]) => l.map((x) => x.length)
  const ml = (l: Ev[]) => l.reduce((a, e) => a + (e.data.ml ?? 0), 0)
  const breast = pick((e) => e.type === 'feeding'), timed = breast.flat().map((e) => feedMs(e, now)).filter((t) => t > 0)
  const formula = pick((e) => e.type === 'bottle' && e.data.milk !== 'materna'), own = pick((e) => e.type === 'bottle' && e.data.milk === 'materna')
  const diapers = pick((e) => e.type === 'diaper'), poop = pick((e) => e.type === 'diaper' && (e.data.state === 'sucio' || e.data.state === 'mixto'))
  const naps = pick((e) => e.type === 'sleep' && !!e.ended_at)
  const some = (l: Ev[][]) => l.some((x) => x.length > 0)
  const often = (l: Ev[][]) => l.filter((x) => x.length > 0).length >= days.length / 2
  const bottle = (kind: string, l: Ev[][]) => !some(l) ? null : often(l)
    ? <Line label={kind} value={`${num(Math.round(mean(l.map(ml)) / 10) * 10, 0)} ml por día`} sub={`${usual(counts(l))} ${usual(counts(l)) === '1' ? 'biberón' : 'biberones'}`} />
    : <Line label={kind} value={`${plural(l.flat().length, 'vez', 'veces')} en total`} sub={`${num(Math.round(ml(l.flat()) / l.flat().length / 10) * 10, 0)} ml cada una`} />
  const poops = mean(counts(poop))
  return <>
    {(some(breast) || some(formula) || some(own)) && <Group kind="feeding" title="Alimentación">
      {some(breast) && <Line label="Teta" value={`${usual(counts(breast))} por día`} sub={timed.length > 0 && `Unos ${dur(mean(timed))} cada una`} />}
      {bottle('Fórmula', formula)}
      {bottle('Leche materna', own)}
    </Group>}
    {some(diapers) && <Group kind="diaper" title="Pañales">
      <Line label="Cambios" value={`${usual(counts(diapers))} por día`} />
      <Line label="Con caca" value={poops === 0 ? 'Ninguno' : Math.round(1 / poops) >= 2 ? `1 cada ${Math.round(1 / poops)} días` : `${num(Math.max(1, Math.round(poops * 2) / 2), 1)} por día`} />
    </Group>}
    {often(naps) && <Group kind="sleep" title="Sueño">
      <Line label="Dormido" value={`${dur(mean(naps.filter((x) => x.length).map((l) => l.reduce((a, e) => a + ms(e.ended_at!) - ms(e.started_at), 0))))} por día`} sub="En los días anotados" />
    </Group>}
  </>
}

function Since({ from, now }: { from: number; now: number }) {
  const { events, agenda } = useStore()
  const recent = events.filter((e) => ms(e.started_at) >= from)
  const measure = (k: 'weight' | 'height' | 'head', label: string, unit: string, dec: number) => {
    const [last, prev] = events.filter((e) => e.type === k && e.data.value)
    if (!last) return null
    const diff = prev && last.data.value! - prev.data.value!
    const gain = prev && (k === 'weight' ? `${num(Math.round(Math.abs(diff) * 1000), 0)} g` : `${num(Math.abs(diff), 1)} cm`)
    return <Line label={label} value={`${num(last.data.value!, dec)} ${unit}`} sub={`El ${date(last.started_at)}${prev ? `, ${diff < 0 ? '−' : '+'}${gain} desde el ${date(prev.started_at)}` : ''}`} />
  }
  const vaccines = agenda.filter((e) => e.type === 'vacuna'), names = (l: Ev[]) => l.map((e) => <span key={e.id} className="each">{e.data.name}</span>)
  const given = vaccines.filter((e) => e.data.done && ms(e.started_at) >= from && ms(e.started_at) <= now)
  const pending = vaccines.filter((e) => !e.data.done).reverse()
  const next = pending.filter((e) => dayKey(ms(e.started_at)) === dayKey(ms(pending[0].started_at)))
  const overdue = pending.length > 0 && ms(pending[0].started_at) < dayStart(now).getTime()
  const temps = recent.filter((e) => e.type === 'temp' && e.data.value), top = temps.reduce<Ev | null>((m, e) => (!m || e.data.value! > m.data.value! ? e : m), null)
  const meds = new Map<string, Ev[]>()
  for (const e of recent) if (e.type === 'med' && e.data.name) { const k = e.data.name.trim().toLocaleLowerCase('es'); meds.set(k, [...(meds.get(k) ?? []), e]) }
  const sizes = [measure('weight', 'Peso', 'kg', 3), measure('height', 'Largo', 'cm', 1), measure('head', 'Cabeza', 'cm', 1)]
  return <>
    {sizes.some(Boolean) && <Group kind="weight" title="Crecimiento">{sizes[0]}{sizes[1]}{sizes[2]}</Group>}
    <Group kind="vacuna" title="Vacunas">
      <Line label="Dadas" value={given.length ? names(given) : 'Ninguna'} sub={given.length > 0 && [...new Set(given.map((e) => date(e.started_at)))].reverse().join(', ')} />
      {next.length > 0 && <Line label={overdue ? 'Pendiente' : 'Próxima'} value={names(next)} sub={`${overdue ? 'Desde el' : 'El'} ${date(next[0].started_at)}`} />}
    </Group>
    {(top || meds.size > 0) && <Group kind="temp" title="Fiebre y remedios">
      {top && <Line label="Máxima" value={`${num(top.data.value!, 1)} °C`} sub={`El ${date(top.started_at)}`} />}
      {[...meds.values()].map((l) => <Line key={l[0].id} label={l[0].data.name!} value={plural(l.length, 'vez', 'veces')} sub={[...new Set(l.map((e) => date(e.started_at)))].reverse().join(', ')} />)}
    </Group>}
  </>
}

function Question({ e }: { e: Ev }) {
  const [text, setText] = useState(e.note ?? '')
  const done = !!e.data.done
  const commit = () => { const t = text.trim(); if (!t) remove(e); else if (t !== e.note) save({ ...e, note: t }) }
  return (
    <li className={done ? 'asked' : ''}>
      <button className={'tickbox' + (done ? ' on' : '')} aria-pressed={done} aria-label={`Listo: ${e.note}`} onClick={() => save({ ...e, data: { ...e.data, done: !done, doneAt: done ? undefined : Date.now() } })}><Check /></button>
      <textarea rows={1} aria-label="Texto" maxLength={500} value={text} onChange={(x) => setText(x.target.value.replace(/\n/g, ' '))} onBlur={commit} onKeyDown={(x) => { if (x.key === 'Enter') { x.preventDefault(); x.currentTarget.blur() } }} />
      <button aria-label={`Borrar: ${e.note}`} onClick={() => remove(e)}><X /></button>
    </li>
  )
}

// Con fecha muy vieja: una versión sin actualizar no las mezcla con los registros de hoy
const LONG_AGO = 18250 * DAY

/** Lista compartida: preguntas, o (con `tell`) cosas para contarle */
function Bullets({ now, tell }: { now: number; tell?: boolean }) {
  const { questions } = useStore()
  const ask = tell ? 'contar' as const : 'pregunta' as const
  const [text, setText] = useState(''), [old, setOld] = useState(false)
  // Una por renglón: así se puede pegar la lista entera desde Notas
  const add = () => {
    const at = Date.now()
    text.split('\n').map((l) => l.replace(/^\s*(?:[-•*◦‣–]|\[[ x]?\]|\d+[.)])\s*/i, '').trim()).filter(Boolean)
      .forEach((note, i, all) => save({ type: 'note', started_at: new Date(at + all.length - i - LONG_AGO).toISOString(), ended_at: null, data: { ask }, note: note.slice(0, 500) }))
    setText('')
  }
  const mine = questions.filter((e) => e.data.ask === ask), open = mine.filter((e) => !e.data.done)
  // Las tachadas quedan a la vista medio día, por si fue sin querer; después se guardan aparte
  const done = mine.filter((e) => e.data.done), fresh = done.filter((e) => now - (e.data.doneAt ?? 0) < DAY / 2)
  const list = [...open, ...(old ? done : fresh)]
  return (
    <section className="field">
      <h2>{tell ? 'Para contarle' : 'Para preguntarle'}</h2>
      <div className="panel asks">
        <form className="ask" onSubmit={(e) => { e.preventDefault(); add() }}>
          <button aria-label={tell ? 'Agregar' : 'Agregar pregunta'} disabled={!text.trim()}><Plus /></button>
          <textarea rows={1} aria-label={tell ? 'Algo para contar' : 'Nueva pregunta'} placeholder={tell ? 'Anotar algo para contarle' : 'Anotar una pregunta'} enterKeyHint="done" value={text} onChange={(e) => setText(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add() } }} />
        </form>
        {list.length > 0 && <ul className="questions">{list.map((e) => <Question key={e.id + e.note} e={e} />)}</ul>}
      </div>
      {!old && done.length > fresh.length && <button className="chip center" onClick={() => setOld(true)}>Ver anteriores ({done.length - fresh.length})</button>}
    </section>
  )
}

export function SummaryPage({ tab }: { tab?: string }) {
  const { events, agenda, questions } = useStore()
  const now = useNow(60_000)
  const today = dayStart(now).getTime()
  const next = agenda.findLast((e) => isPed(e) && ms(e.started_at) + HOUR >= now)
  const last = agenda.find((e) => isPed(e) && ms(e.started_at) + HOUR < now)
  const from = last ? ms(last.started_at) : addDays(dayStart(now), -30).getTime()
  const week = addDays(dayStart(now), -7).getTime(), after = addDays(dayStart(from), 1).getTime()
  const [all, setAll] = useState(false)
  // Recién salidos de un turno no hay días suficientes: vale la última semana
  const start = after < week ? (all ? after : week) : after <= today - 3 * DAY ? after : week
  const days = daily(events, start, today)
  const label = last ? `Desde el ${date(from)}` : 'Últimos 30 días'
  const open = questions.filter((e) => !e.data.done).length
  return (
    <Page title="Salud y estadísticas">
      <SectionTabs at="pediatra" />
      {next && <Item e={next} now={now} dated />}
      <Choice value={tab === 'resumen' ? 'resumen' : 'notas'} options={[['notas', open ? `Notas (${open})` : 'Notas'], ['resumen', 'Resumen']]} onChange={(v) => replace(v === 'notas' ? 'pediatra' : 'pediatra/resumen')} />
      {tab !== 'resumen' ? <><Bullets key="p" now={now} /><Bullets key="c" tell now={now} /></> : <>
        {after < week && <div className="chips"><button className="chip" aria-pressed={!all} onClick={() => setAll(false)}>Última semana</button><button className="chip" aria-pressed={all} onClick={() => setAll(true)}>{label}</button></div>}
        <div className="panel sums">
          {days.length ? <Averages days={days} now={now} /> : <p className="empty">Todavía no hay días completos</p>}
          <Since from={dayStart(from).getTime()} now={now} />
        </div>
        <p className="hint">{days.length > 0 && `Los promedios salen de ${plural(days.length, 'día completo', 'días completos')}, sin contar hoy. `}Vacunas, fiebre y remedios: {last ? `desde el turno del ${date(from)}` : 'últimos 30 días'}.</p>
      </>}
    </Page>
  )
}
