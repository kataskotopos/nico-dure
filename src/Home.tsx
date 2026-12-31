import { Check, ChevronRight, CircleHelp, CloudOff, Moon, Plus, Settings, Stethoscope, TriangleAlert } from 'lucide-react'
import { finishFeeding, wakeUp } from './actions'
import { backend } from './backend'
import { SideTimers } from './Feeding'
import { Notices } from './Agenda'
import { DailyCards } from './Daily'
import { Away } from './Away'
import { LullabyButton } from './Lullaby'
import { GROUPS, KINDS, detail, isActive, lastSide, num, running, feedMs, title } from './kinds'
import { go, replace } from './router'
import { useStore } from './store'
import { addDays, age, ago, clock, dayName, dayStart, dur, ms, useNow } from './time'
import { Timeline } from './Diary'
import { toggleFav, useFavs } from './favs'
import { Field, Icon, Page } from './ui'
import type { Ev, Kind } from './types'

export function Row({ e, now }: { e: Ev; now: number }) {
  const text = detail(e, now)
  return (
    <button className="row" onClick={() => go(e.type === 'feeding' && isActive(e) ? 'pecho' : 'editar/' + e.id)}>
      <Icon kind={e.type} />
      <span className="row-text">
        <strong>{title(e)}</strong>
        {text && <span>{text}</span>}
        {e.note && <span className="row-note">{e.note}</span>}
      </span>
      {e.created_by_name && !e.data.imported && <span className="who">{e.created_by_name}</span>}
    </button>
  )
}

export const add = (k: Kind) => go(k === 'feeding' ? 'pecho' : 'nuevo/' + k)

export const Fab = ({ kind }: { kind?: Kind }) => (
  <button className={'fab' + (kind ? ' c-' + KINDS[kind].color : '')} aria-label="Agregar registro" onClick={() => (kind ? add(kind) : go('agregar'))}><Plus /></button>
)

/** Resumen de un día para un solo tipo de registro */
export function dayTotal(k: Kind, list: Ev[], now: number) {
  const ml = list.reduce((a, e) => a + (e.data.ml ?? 0), 0)
  const t = list.reduce((a, e) => a + (k === 'feeding' ? feedMs(e, now) : k === 'sleep' ? ms(e.ended_at ?? e.started_at) - ms(e.started_at) : 0), 0)
  return [`${list.length} ${list.length === 1 ? 'vez' : 'veces'}`, ml > 0 && `${num(ml)} ml`, t > 0 && dur(t)].filter(Boolean).join(' · ')
}

export function AddPage() {
  return (
    <Page title="Agregar">
      {GROUPS.map(([name, kinds]) => (
        <Field key={name} label={name}>
          <div className="add-grid">{kinds.map((k) => <button key={k} className={'mini c-' + KINDS[k].color} onClick={() => { replace(k === 'feeding' ? 'pecho' : 'nuevo/' + k) }}><span className="icon">{KINDS[k].icon}</span>{KINDS[k].label}</button>)}</div>
        </Field>
      ))}
      <Field label="Agenda">
        <div className="add-grid">
          <button className="mini c-blue" onClick={() => replace('nuevo/turno')}><span className="icon">{KINDS.turno.icon}</span>Turno</button>
          <button className="mini c-teal" onClick={() => replace('nuevo/vacuna')}><span className="icon">{KINDS.vacuna.icon}</span>Vacuna</button>
          <button className="mini c-blue" onClick={() => replace('pediatra')}><span className="icon"><CircleHelp strokeWidth={1.8} /></span>Nota pediatra</button>
        </div>
      </Field>
    </Page>
  )
}

export function ShortcutsPage() {
  const favs = useFavs()
  return (
    <Page title="Accesos directos">
      {GROUPS.map(([name, kinds]) => (
        <Field key={name} label={name}>
          <div className="add-grid">{kinds.map((k) => <button key={k} className={'mini pick c-' + KINDS[k].color} aria-pressed={favs.includes(k)} onClick={() => toggleFav(k)}><span className="icon">{KINDS[k].icon}</span>{KINDS[k].label}{favs.includes(k) && <Check className="tick" />}</button>)}</div>
        </Field>
      ))}
    </Page>
  )
}

export function Home() {
  const { events, profile, pending, online, problem } = useStore()
  const feeding = events.find((e) => e.type === 'feeding' && isActive(e))
  const sleeping = events.find((e) => e.type === 'sleep' && isActive(e))
  const now = useNow(feeding && running(feeding) ? 1000 : 20_000)
  const today = dayStart(now).getTime()
  const todays = events.filter((e) => ms(e.started_at) >= today)
  const favs = useFavs()
  const fam = profile!.family
  const edit = (id: string) => go('editar/' + id)
  const last = (k: Kind) => events.find((e) => e.type === k && !e.data.daily)

  const since = (k: Kind) => {
    const e = last(k)
    if (!e) return ''
    if (k === 'feeding') {
      if (isActive(e)) return 'en curso'
      const s = lastSide(e)
      return ago(ms(e.ended_at ?? e.started_at), now) + (s ? ` (${s === 'L' ? 'I' : 'D'})` : '')
    }
    return ago(ms(e.started_at), now)
  }
  const measure = (k: 'weight' | 'height', unit: string, dec: number) => {
    const e = last(k)
    return <button className="measure" onClick={() => go('stats/crecimiento')}><strong>{e ? `${num(e.data.value ?? 0, dec)} ${unit}` : '—'}</strong><span>{KINDS[k].label}</span></button>
  }

  return (
    <div className="home">
      <header className="top">
        <button className="round" onClick={() => go('pediatra')} aria-label="Salud y estadísticas"><Stethoscope /></button>
        <button className="avatar" onClick={() => go('ajustes')} aria-label="Perfil">
          {fam.photo ? <img src={fam.photo} alt="" /> : <img src="/icon.svg" alt="" />}
        </button>
        <button className="round" onClick={() => go('ajustes')} aria-label="Ajustes"><Settings /></button>
        {measure('height', 'cm', 1)}
        <div className="baby"><strong>{fam.baby_name}</strong><span>{age(fam.birth_date, now)}</span></div>
        {measure('weight', 'kg', 2)}
      </header>

      <div className="stage">
        {backend.demo && <p className="banner">Modo de prueba: lo que cargues queda solo en este teléfono.</p>}
        {problem ? <p className="banner bad"><TriangleAlert />Hay {pending} registros que el servidor no aceptó.</p>
          : !online && <p className="banner"><CloudOff />Sin conexión.{pending ? ` ${pending} por enviar: se suben solos.` : ' Podés seguir cargando.'}</p>}

        <Away now={now} />
        <Notices now={now} />
        {feeding && (
          <section className="active c-green">
            <div className="active-head"><strong>Lactancia</strong><span>{clock(feedMs(feeding, now))}</span></div>
            <SideTimers ev={feeding} />
            {!running(feeding) && <button className="primary" onClick={() => finishFeeding(feeding, edit)}>Guardar</button>}
          </section>
        )}
        {sleeping && (
          <section className="active sleeping c-violet">
            <span className="icon"><Moon /></span>
            <span className="row-text"><strong>Durmiendo</strong><span>{dur(now - ms(sleeping.started_at))}</span></span>
            <button className="primary" onClick={() => wakeUp(sleeping, edit)}>Se despertó</button>
          </section>
        )}

        <div className="cards">
          {favs.map((k) => {
            const n = todays.filter((e) => e.type === k && !e.data.daily).length, s = since(k)
            return (
              <div key={k} className={'card c-' + KINDS[k].color}>
                <button className="card-main" onClick={() => go('diario/' + k)} aria-label={[KINDS[k].label, s, n && `${n} hoy`].filter(Boolean).join(', ')}>
                  <span className="card-icon">{KINDS[k].icon}</span>
                  <strong>{KINDS[k].label}</strong>
                  <span>{s || '—'}</span>
                </button>
                {n > 0 && <span className="count">{n}</span>}
                <button className="plus" onClick={() => add(k)} aria-label={`Agregar ${KINDS[k].label}`}><Plus /></button>
              </div>
            )
          })}
          <button className="card new" onClick={() => go('accesos')} aria-label="Agregar acceso directo"><Plus />Agregar</button>
        </div>
        <DailyCards now={now} />
        {[0, 1, 2].map((n) => {
          const day = addDays(dayStart(now), -n), end = addDays(day, 1).getTime()
          const list = events.filter((e) => ms(e.started_at) >= day.getTime() && ms(e.started_at) < end && !isActive(e))
          if (n && !list.length) return null
          return (
            <section key={n} className="day-group">
              <div className="list-head"><h2>{dayName(day, now)}</h2>{n === 0 && <button onClick={() => go('diario')}>Diario <ChevronRight /></button>}</div>
              {list.length ? <Timeline events={list} now={now} /> : <p className="empty">Sin registros</p>}
            </section>
          )
        })}
      </div>
      <LullabyButton float />
      <Fab />
    </div>
  )
}
