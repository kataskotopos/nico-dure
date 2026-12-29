import { Bell, CalendarDays, Check, ChevronRight, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { agendaOn, dismiss, feedOn, notices, pushOff, pushOn, setPrefs, useAlerts } from './alerts'
import { backend } from './backend'
import { KINDS } from './kinds'
import { back, go } from './router'
import { remove, save, toast, useStore } from './store'
import { HOUR, addDays, dayKey, dayName, dayStart, dur, fromKey, hhmm, ms, toInput, useNow } from './time'
import { Choice, Field, Icon, Note, Page, Stepper } from './ui'
import type { Ev } from './types'

type Type = 'turno' | 'vacuna'
const when = (e: Ev, now: number) => dayName(new Date(e.started_at), now) + (e.type === 'turno' ? `, ${hhmm(e.started_at)}` : '')
const past = (e: Ev, now: number) => (e.type === 'turno' ? ms(e.started_at) + HOUR < now : !!e.data.done)
const late = (e: Ev, now: number) => e.type === 'vacuna' && !e.data.done && ms(e.started_at) < dayStart(now).getTime()

function Item({ e, now }: { e: Ev; now: number }) {
  const vaccine = e.type === 'vacuna'
  return (
    <div className="agenda-item">
      <button className="row" onClick={() => go('editar/' + e.id)}>
        <Icon kind={e.type} />
        <span className="row-text"><strong>{e.data.name}</strong><span>{late(e, now) ? 'Era el ' + new Date(e.started_at).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' }) : when(e, now)}{e.data.place && ` · ${e.data.place}`}</span></span>
      </button>
      {vaccine && <button className={'done c-teal' + (e.data.done ? ' on' : '')} aria-pressed={!!e.data.done} aria-label={`${e.data.name}: aplicada`} onClick={() => save({ ...e, data: { ...e.data, done: !e.data.done } })}><Check /></button>}
    </div>
  )
}

export function AgendaPage() {
  const { agenda } = useStore()
  const now = useNow(60_000)
  const [old, setOld] = useState(false)
  const next = [...agenda].reverse().filter((e) => !past(e, now)), gone = agenda.filter((e) => past(e, now))
  const list = (t: Type) => next.filter((e) => e.type === t)
  return (
    <Page title="Turnos y vacunas" action={<button className="round" aria-label="Avisos" onClick={() => go('avisos')}><Bell /></button>}>
      {(['turno', 'vacuna'] as const).map((t) => (
        <Field key={t} label={t === 'turno' ? 'Turnos' : 'Vacunas'}>
          {list(t).map((e) => <Item key={e.id} e={e} now={now} />)}
          <button className="chip center" onClick={() => go('nuevo/' + t)}>+ {t === 'turno' ? 'Turno' : 'Vacuna'}</button>
        </Field>
      ))}
      {gone.length > 0 && (old
        ? <Field label="Anteriores">{gone.map((e) => <Item key={e.id} e={e} now={now} />)}</Field>
        : <button className="more" onClick={() => setOld(true)}>Ver anteriores</button>)}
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
  const places = vaccine ? [] : [...new Set(agenda.map((e) => e.data.place).filter((x): x is string => !!x))].slice(0, 4)
  const submit = () => {
    save({ id: ev?.id, type: kind, started_at: new Date(at).toISOString(), ended_at: null, note, data: { ...ev?.data, name: name.trim(), place: place.trim() || undefined, remind } })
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
      <Field label={vaccine ? 'Fecha' : 'Día y hora'}>
        <label className="input when">
          <span>{dayName(new Date(at))}{!vaccine && `, ${hhmm(at)}`}</span>
          {vaccine
            ? <input type="date" aria-label="Fecha" value={dayKey(at)} onChange={(e) => { if (e.target.value) setAt(fromKey(e.target.value).getTime() + 9 * HOUR) }} />
            : <input type="datetime-local" aria-label="Día y hora" value={toInput(at)} onChange={(e) => { const v = Date.parse(e.target.value); if (!isNaN(v)) setAt(v) }} />}
        </label>
      </Field>
      {!vaccine && <Field label="Dónde">
        {places.length > 0 && <div className="chips">{places.map((p) => <button key={p} className="chip" aria-pressed={p === place} onClick={() => setPlace(p)}>{p}</button>)}</div>}
        <input className="input" aria-label="Dónde" placeholder="Opcional" maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} />
      </Field>}
      <Field label="Recordar">
        <div className="chips">{REMIND[kind].map(([m, l]) => <button key={m} className="chip" aria-pressed={remind.includes(m)} onClick={() => setRemind(remind.includes(m) ? remind.filter((x) => x !== m) : [...remind, m])}>{l}</button>)}</div>
      </Field>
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
      <button onClick={() => go(n.kind === 'toma' ? 'pecho' : 'editar/' + n.ev!.id)}>
        {n.kind === 'toma' ? KINDS.feeding.icon : KINDS[n.kind].icon}
        <span>{n.kind === 'toma' ? <><strong>¿Hora de comer?</strong> Hace {dur(Math.floor((now - n.since!) / 60_000) * 60_000)}</>
          : <><strong>{n.ev!.data.name}</strong> {late(n.ev!, now) ? 'pendiente' : when(n.ev!, now).toLowerCase()}</>}</span>
      </button>
      <button aria-label="Cerrar aviso" onClick={() => dismiss(n.key)}><X /></button>
    </div>
  ))}</>
}

export function AgendaRow({ now }: { now: number }) {
  const { agenda } = useStore()
  const next = [...agenda].reverse().find((e) => !past(e, now))
  return (
    <button className="row agenda-row c-blue" onClick={() => go('agenda')}>
      <span className="icon"><CalendarDays /></span>
      <span className="row-text"><strong>{next ? next.data.name : 'Turnos y vacunas'}</strong>{next && <span>{late(next, now) ? 'Vacuna pendiente' : when(next, now)}</span>}</span>
      {next ? <ChevronRight className="chev" /> : <Plus className="chev" />}
    </button>
  )
}
