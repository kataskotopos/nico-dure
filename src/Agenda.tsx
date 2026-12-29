import { Bell, Check, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { agendaOn, dismiss, feedOn, medOn, notices, pushOff, pushOn, setPrefs, useAlerts } from './alerts'
import { awayOn, setAway } from './Away'
import { backend } from './backend'
import { KINDS } from './kinds'
import { back, go, replace } from './router'
import { remove, save, toast, useStore } from './store'
import { HOUR, addDays, dayKey, dayName, dayStart, dur, fromKey, hhmm, ms, toInput, useNow } from './time'
import { Choice, Field, Icon, Note, Page, SectionTabs, Stepper } from './ui'
import type { Ev } from './types'

type Type = 'turno' | 'vacuna'
const year = (d: Date) => (d.getFullYear() === new Date().getFullYear() ? '' : ` de ${d.getFullYear()}`)
const day = (e: Ev, now: number) => { const d = new Date(e.started_at), n = dayName(d, now); return n.includes(' de ') ? n + year(d) : n }
const when = (e: Ev, now: number) => day(e, now) + (e.type === 'turno' ? `, ${hhmm(e.started_at)}` : '')
const past = (e: Ev, now: number) => (e.type === 'turno' ? ms(e.started_at) + HOUR < now : !!e.data.done)
const late = (e: Ev, now: number) => e.type === 'vacuna' && !e.data.done && ms(e.started_at) < dayStart(now).getTime()

/** Al tildarla queda con la fecha de hoy; al destildarla vuelve a la que tenía prevista */
function toggleDone(e: Ev) {
  const { plan, ...data } = e.data
  if (e.data.done) return save({ ...e, started_at: plan ?? e.started_at, data: { ...data, done: false } })
  save({ ...e, started_at: new Date(dayStart(Date.now()).getTime() + 9 * HOUR).toISOString(), data: { ...data, done: true, plan: e.started_at } })
  toast('Aplicada hoy', { label: 'Cambiar fecha', run: () => go('editar/' + e.id) })
}

function Item({ e, now, dated }: { e: Ev; now: number; dated?: boolean }) {
  const text = [dated && when(e, now), e.data.place, e.note].filter(Boolean).join(' · ')
  return (
    <div className="agenda-item">
      <button className="row" onClick={() => go('editar/' + e.id)}>
        <Icon kind={e.type} />
        <span className="row-text"><strong>{e.data.name}</strong>{text && <span>{text}</span>}</span>
      </button>
      {e.type === 'vacuna' && <button className={'done c-teal' + (e.data.done ? ' on' : '')} aria-pressed={!!e.data.done} aria-label={`${e.data.name}: aplicada`} onClick={() => toggleDone(e)}><Check /></button>}
    </div>
  )
}

/** Como el de papel: una fila por vacuna y adentro sus dosis. "Séxtuple, 2ª dosis" es la vacuna y la dosis */
function Carnet({ list, now }: { list: Ev[]; now: number }) {
  const rows = new Map<string, { name: string; doses: [string, Ev][] }>()
  for (const e of list) {
    const [name, ...rest] = e.data.name!.split(','), k = name.trim().toLocaleLowerCase('es')
    if (!rows.has(k)) rows.set(k, { name: name.trim(), doses: [] })
    rows.get(k)!.doses.push([rest.join(',').trim(), e])
  }
  const date = (e: Ev) => new Date(e.started_at).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', year: '2-digit' })
  return <div className="carnet panel c-teal">{[...rows.values()].map(({ name, doses }) => (
    <section key={name}>
      <h3>{name}</h3>
      <div>{doses.map(([dose, e]) => (
        <button key={e.id} className={e.data.done ? 'given' : late(e, now) ? 'late' : ''} aria-label={`${e.data.name}, ${e.data.done ? 'aplicada el' : late(e, now) ? 'pendiente desde el' : 'prevista para el'} ${date(e)}`} onClick={() => go('editar/' + e.id)}>
          {e.data.done && <Check />}<span>{dose && <small>{dose}</small>}{date(e)}</span>
        </button>
      ))}</div>
    </section>
  ))}</div>
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** El mes va en la dirección: al volver de editar algo se sigue en el mismo */
function Calendar({ list, now, month }: { list: Ev[]; now: number; month?: string }) {
  const first = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? fromKey(month + '-01') : new Date(new Date(now).getFullYear(), new Date(now).getMonth(), 1)
  const [sel, setSel] = useState<string | null>(null)
  const key = dayKey(first).slice(0, 7), today = dayKey(now)
  const show = (d: Date) => { setSel(null); replace('ficha/calendario/' + dayKey(d).slice(0, 7)) }
  const move = (n: number) => show(new Date(first.getFullYear(), first.getMonth() + n, 1))
  const by = new Map<string, Ev[]>()
  for (const e of list) { const k = dayKey(ms(e.started_at)); by.set(k, [...(by.get(k) ?? []), e]) }
  const inMonth = list.filter((e) => dayKey(ms(e.started_at)).startsWith(key))
  const items = sel ? by.get(sel) ?? [] : inMonth
  const next = list.find((e) => dayKey(ms(e.started_at)).slice(0, 7) > key)
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const state = (e: Ev) => (e.type === 'turno' ? 'c-blue' : e.data.done ? 'c-teal' : late(e, now) ? 'c-rose todo' : 'c-teal todo')
  return <>
    <section className="panel calendar">
      <div className="daynav">
        <button className="round" onClick={() => move(-1)} aria-label="Mes anterior"><ChevronLeft /></button>
        <h2 aria-live="polite">{cap(first.toLocaleDateString('es-AR', { month: 'long' }))} {first.getFullYear()}</h2>
        <button className="round" onClick={() => move(1)} aria-label="Mes siguiente"><ChevronRight /></button>
      </div>
      <div className="month">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => <small key={i} aria-hidden="true">{d}</small>)}
        {Array.from({ length: days }, (_, i) => {
          const k = `${key}-${String(i + 1).padStart(2, '0')}`, evs = by.get(k)
          const style = i ? undefined : { gridColumnStart: ((first.getDay() + 6) % 7) + 1 }, cls = k === today ? 'today' : undefined
          if (!evs) return <span key={k} className={cls} style={style}>{i + 1}</span>
          return <button key={k} className={cls} style={style} aria-pressed={sel === k} aria-label={`${i + 1}: ${evs.map((e) => e.data.name).join(', ')}`} onClick={() => setSel(sel === k ? null : k)}>
            {i + 1}<i>{evs.slice(0, 4).map((e) => <b key={e.id} className={state(e)} />)}</i>
          </button>
        })}
      </div>
    </section>
    {items.map((e) => <Item key={e.id} e={e} now={now} dated />)}
    {!inMonth.length && <p className="empty">Nada este mes</p>}
    {!inMonth.length && next && <button className="chip center" onClick={() => show(new Date(next.started_at))}>Ir a {new Date(next.started_at).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })}</button>}
    <div className="chips center"><button className="chip" onClick={() => go('nuevo/turno')}>+ Turno</button><button className="chip" onClick={() => go('nuevo/vacuna')}>+ Vacuna</button></div>
  </>
}

export function HealthPage({ view, month }: { view?: string; month?: string }) {
  const { agenda } = useStore()
  const now = useNow(60_000)
  const [old, setOld] = useState(false)
  const asc = [...agenda].reverse(), vaccines = asc.filter((e) => e.type === 'vacuna')
  const turnos = asc.filter((e) => e.type === 'turno' && !past(e, now)), gone = agenda.filter((e) => e.type === 'turno' && past(e, now))
  const days = vaccines.filter((e) => !e.data.done).reduce<Ev[][]>((out, e) => {
    const list = out.at(-1)
    if (list && dayKey(ms(list[0].started_at)) === dayKey(ms(e.started_at))) list.push(e); else out.push([e])
    return out
  }, [])
  // Lo atrasado y la fecha que sigue; el resto está en el carnet
  const soon = days.filter((d) => late(d[0], now)).length + 1
  return (
    <Page title="Salud y estadísticas" action={<button className="round" aria-label="Avisos" onClick={() => go('avisos')}><Bell /></button>}>
      <SectionTabs at="salud" />
      <button className="input link" onClick={() => go('pediatra')}>Resumen para la pediatra<ChevronRight /></button>
      <Choice value={view === 'calendario' ? 'calendario' : 'lista'} options={[['lista', 'Lista'], ['calendario', 'Calendario']]} onChange={(v) => replace(v === 'lista' ? 'ficha' : 'ficha/calendario')} />
      {view === 'calendario' ? <Calendar list={asc} now={now} month={month} /> : <>
      {days.length > 0 && <Field label="Próximas vacunas">
        {days.slice(0, soon).map((list) => (
          <div key={list[0].id} className="vaccine-day">
            <h3 className={late(list[0], now) ? 'late' : ''}>{late(list[0], now) ? 'Pendiente desde el ' + day(list[0], now).toLowerCase() : day(list[0], now)}</h3>
            {list.map((e) => <Item key={e.id} e={e} now={now} />)}
          </div>
        ))}
      </Field>}
      <Field label="Turnos">
        {turnos.map((e) => <Item key={e.id} e={e} now={now} dated />)}
        {old && gone.map((e) => <Item key={e.id} e={e} now={now} dated />)}
        <div className="chips center"><button className="chip" onClick={() => go('nuevo/turno')}>+ Turno</button>{gone.length > 0 && !old && <button className="chip" onClick={() => setOld(true)}>Ver anteriores ({gone.length})</button>}</div>
      </Field>
      <Field label="Carnet de vacunas">
        {vaccines.length > 0 && <Carnet list={vaccines} now={now} />}
        <button className="chip center" onClick={() => go('nuevo/vacuna')}>+ Vacuna</button>
      </Field>
      </>}
    </Page>
  )
}

const REMIND: Record<Type, [number, string][]> = {
  turno: [[10080, '1 semana antes'], [1440, 'El día antes'], [120, '2 horas antes']],
  vacuna: [[10080, '1 semana antes'], [1440, 'El día antes'], [0, 'Ese día']],
}

export function AgendaForm({ kind, ev }: { kind: Type; ev?: Ev }) {
  const { agenda } = useStore()
  const vaccine = kind === 'vacuna'
  const [name, setName] = useState(ev?.data.name ?? (vaccine ? '' : 'Pediatra'))
  const [place, setPlace] = useState(ev?.data.place ?? '')
  const [at, setAt] = useState(() => (ev ? ms(ev.started_at) : addDays(dayStart(Date.now()), 1).getTime() + (vaccine ? 9 : 10) * HOUR))
  const [remind, setRemind] = useState(ev?.data.remind ?? [1440])
  const [note, setNote] = useState(ev?.note ?? '')
  const [done, setDone] = useState(!!ev?.data.done)
  const today = dayStart(Date.now()).getTime() + 9 * HOUR
  // Aplicada no puede quedar con fecha futura; si vuelve a pendiente, recupera la prevista
  const mark = (d: boolean) => { setDone(d); if (d) setAt((t) => Math.min(t, today)); else if (ev) setAt(ms(ev.data.plan ?? ev.started_at)) }
  const places = vaccine ? [] : [...new Set(agenda.map((e) => e.data.place).filter((x): x is string => !!x))].slice(0, 4)
  const submit = () => {
    const plan = done ? (ev?.data.plan ?? (ev && !ev.data.done ? ev.started_at : undefined)) : undefined
    save({ id: ev?.id, type: kind, started_at: new Date(at).toISOString(), ended_at: null, note, data: { ...ev?.data, name: name.trim(), place: place.trim() || undefined, remind, ...(vaccine && { done, plan }) } })
    toast(ev ? 'Cambios guardados' : vaccine ? 'Vacuna guardada' : 'Turno guardado')
    back()
  }
  return (
    <Page kind={kind} title={KINDS[kind].label} footer={<>
      {ev && <button className="ghost" aria-label="Borrar" onClick={() => { remove(ev); back() }}><Trash2 /></button>}
      <button className="primary" disabled={!name.trim()} onClick={submit}>{name.trim() ? 'Guardar' : 'Falta el nombre'}</button></>}>
      <Field label={vaccine ? 'Vacuna' : 'Con quién'}>
        <input className="input" aria-label={vaccine ? 'Vacuna' : 'Con quién'} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {vaccine && <Choice value={done ? 'si' : 'no'} options={[['no', 'Pendiente'], ['si', 'Aplicada']]} onChange={(v) => mark(v === 'si')} />}
      <Field label={!vaccine ? 'Día y hora' : done ? 'Aplicada el' : 'Fecha'}>
        <label className="input when">
          <span>{dayName(new Date(at))}{year(new Date(at))}{!vaccine && `, ${hhmm(at)}`}</span>
          {vaccine
            ? <input type="date" aria-label="Fecha" max={done ? dayKey(Date.now()) : undefined} value={dayKey(at)} onChange={(e) => { if (e.target.value) setAt(fromKey(e.target.value).getTime() + 9 * HOUR) }} />
            : <input type="datetime-local" aria-label="Día y hora" value={toInput(at)} onChange={(e) => { const v = Date.parse(e.target.value); if (!isNaN(v)) setAt(v) }} />}
        </label>
      </Field>
      {!vaccine && <Field label="Dónde">
        {places.length > 0 && <div className="chips">{places.map((p) => <button key={p} className="chip" aria-pressed={p === place} onClick={() => setPlace(p)}>{p}</button>)}</div>}
        <input className="input" aria-label="Dónde" placeholder="Opcional" maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} />
      </Field>}
      {!done && <Field label="Recordar">
        <div className="chips">{REMIND[kind].map(([m, l]) => <button key={m} className="chip" aria-pressed={remind.includes(m)} onClick={() => setRemind(remind.includes(m) ? remind.filter((x) => x !== m) : [...remind, m])}>{l}</button>)}</div>
      </Field>}
      <Note value={note} onChange={setNote} />
    </Page>
  )
}

const ON_OFF: ['si' | 'no', string][] = [['si', 'Prendido'], ['no', 'Apagado']]
const PUSH_HELP = {
  install: 'En iPhone, primero agregá la app a la pantalla de inicio y abrila desde ese ícono.',
  denied: 'Están bloqueadas. Permitilas para esta app en los ajustes del teléfono y volvé a entrar.',
  none: 'Este navegador no permite notificaciones.',
}

export function AlertsPage() {
  const { profile } = useStore()
  const { prefs, push } = useAlerts()
  const [busy, setBusy] = useState(false)
  const [away, setAwayOn] = useState(awayOn(profile!.me))
  const me = profile!.me, feed = feedOn(prefs, me)
  const help = backend.demo ? 'No funcionan en modo de prueba.' : push === 'on' || push === 'off' ? null : PUSH_HELP[push]
  return (
    <Page title="Avisos">
      <Field label="Próxima toma">
        <Choice value={feed ? 'si' : 'no'} options={ON_OFF} onChange={(v) => setPrefs({ feed: v === 'si' })} />
        {feed && <>
          <Stepper label="horas" unit="h" step={0.5} dec={1} value={prefs.feed_hours} onChange={(h) => h !== undefined && setPrefs({ feed_hours: Math.min(12, Math.max(0.5, h)) })} />
          <Choice value={prefs.feed_from} options={[['teta', 'Desde la última teta'], ['toma', 'Teta o biberón']]} onChange={(feed_from) => setPrefs({ feed_from })} />
        </>}
      </Field>
      <Field label="Turnos y vacunas">
        <Choice value={agendaOn(prefs, me) ? 'si' : 'no'} options={ON_OFF} onChange={(v) => setPrefs({ agenda: v === 'si' })} />
      </Field>
      <Field label="Próxima dosis de un remedio">
        <Choice value={medOn(prefs, me) ? 'si' : 'no'} options={ON_OFF} onChange={(v) => setPrefs({ med: v === 'si' })} />
      </Field>
      <Field label="Mientras no estabas">
        <Choice value={away ? 'si' : 'no'} options={ON_OFF} onChange={(v) => { setAway(v === 'si'); setAwayOn(v === 'si') }} />
        <p className="hint">Al volver a abrir la app después de varias horas, un resumen de lo que cargaron los demás.</p>
      </Field>
      <Field label="Notificaciones en este teléfono">
        {help ? <p className="hint">{help}</p>
          : <Choice disabled={busy} value={push === 'on' ? 'si' : 'no'} options={[['si', 'Prendidas'], ['no', 'Apagadas']]} onChange={(v) => {
            if ((v === 'si') === (push === 'on')) return
            setBusy(true); void (v === 'si' ? pushOn() : pushOff()).finally(() => setBusy(false))
          }} />}
      </Field>
    </Page>
  )
}

/** Avisos dentro de la app: quedan arriba del inicio hasta que se cierran o se resuelven */
export function Notices({ now }: { now: number }) {
  const { events, agenda, profile } = useStore()
  const alerts = useAlerts()
  return <>{notices(events, agenda, profile!.me, alerts, now).map((n) => (
    <div key={n.key} className={'notice c-' + (n.kind === 'toma' ? 'green' : KINDS[n.kind].color)} role="status">
      <button onClick={() => go(n.kind === 'toma' ? 'pecho' : n.kind === 'med' ? 'nuevo/med' : n.kind === 'vacuna' ? 'ficha' : /pediatra/i.test(n.evs![0].data.name ?? '') ? 'pediatra' : 'editar/' + n.evs![0].id)}>
        {n.kind === 'toma' ? KINDS.feeding.icon : KINDS[n.kind].icon}
        <span>{n.kind === 'toma' ? <><strong>¿Hora de comer?</strong> Hace {dur(Math.floor((now - n.since!) / 60_000) * 60_000)}</>
          : n.kind === 'med' ? <><strong>{n.evs![0].data.name}</strong> última hace {dur(Math.floor((now - n.since!) / 60_000) * 60_000)}</>
          : <><strong>{n.evs!.length > 1 ? `${n.evs!.length} vacunas` : n.evs![0].data.name}</strong> {late(n.evs![0], now) ? (n.evs!.length > 1 ? 'pendientes' : 'pendiente') : when(n.evs![0], now).toLowerCase()}</>}</span>
      </button>
      <button aria-label="Cerrar aviso" onClick={() => dismiss(n.key)}><X /></button>
    </div>
  ))}</>
}
