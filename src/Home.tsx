import { ChartColumn, ChevronRight, CloudOff, Moon, Settings, TriangleAlert } from 'lucide-react'
import { finishFeeding, wakeUp } from './actions'
import { backend } from './backend'
import { SideButtons } from './Feeding'
import { KINDS, MAIN, MORE, detail, isActive, lastSide, num, running, sideMs, title } from './kinds'
import { go } from './router'
import { useStore } from './store'
import { addDays, age, ago, clock, dayKey, dayName, dayStart, dur, hhmm, ms, useNow } from './time'
import { Icon } from './ui'
import type { Ev, Kind } from './types'

function Row({ e, now }: { e: Ev; now: number }) {
  const text = detail(e, now)
  return (
    <button className="row" onClick={() => go(e.type === 'feeding' && isActive(e) ? 'pecho' : 'editar/' + e.id)}>
      <Icon kind={e.type} />
      <span className="row-text">
        <strong>{title(e)}</strong>
        {text && <span>{text}</span>}
        {e.note && <span className="row-note">{e.note}</span>}
      </span>
      {e.created_by_name && <span className="who">{e.created_by_name}</span>}
    </button>
  )
}

/** Registros enganchados a una línea vertical, con la hora a la izquierda */
export const Timeline = ({ events, now }: { events: Ev[]; now: number }) => (
  <ol className="timeline">
    {events.map((e) => (
      <li key={e.id} className={'c-' + KINDS[e.type].color}><time>{hhmm(e.started_at)}</time><Row e={e} now={now} /></li>
    ))}
  </ol>
)

export const open = (k: Kind) => go(k === 'feeding' ? 'pecho' : 'nuevo/' + k)

export function Home() {
  const { events, profile, pending, online, problem } = useStore()
  const feeding = events.find((e) => e.type === 'feeding' && isActive(e))
  const sleeping = events.find((e) => e.type === 'sleep' && isActive(e))
  const now = useNow(feeding && running(feeding) ? 1000 : 20_000)
  const today = dayStart(now).getTime()
  const todays = events.filter((e) => ms(e.started_at) >= today)
  const fam = profile!.family
  const edit = (id: string) => go('editar/' + id)
  const last = (k: Kind) => events.find((e) => e.type === k)

  const since = (k: Kind) => {
    const e = last(k)
    if (!e) return ''
    if (k === 'feeding') {
      if (isActive(e)) return 'en curso'
      const s = lastSide(e)
      return ago(ms(e.ended_at ?? e.started_at), now) + (s ? ` · ${s === 'L' ? 'izq.' : 'der.'}` : '')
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
        <button className="round" onClick={() => go('stats')} aria-label="Estadísticas"><ChartColumn /></button>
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

        {feeding && (
          <section className="active c-green">
            <div className="active-head"><strong>Lactancia</strong><span>{clock(sideMs(feeding, 'L', now) + sideMs(feeding, 'R', now))}</span></div>
            <SideButtons ev={feeding} />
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
          {MAIN.map((k) => {
            const n = todays.filter((e) => e.type === k).length
            return (
              <button key={k} className={'card c-' + KINDS[k].color} aria-label={[KINDS[k].label, since(k), n && `${n} hoy`].filter(Boolean).join(', ')} onClick={() => open(k)}>
                <span className="card-top"><span className="card-icon">{KINDS[k].icon}</span>{n > 0 && <span className="count">{n}</span>}</span>
                <strong>{KINDS[k].label}</strong>
                <span>{since(k)}</span>
              </button>
            )
          })}
        </div>
        <div className="more">
          {MORE.map((k) => <button key={k} className={'mini c-' + KINDS[k].color} onClick={() => open(k)}><span className="icon">{KINDS[k].icon}</span>{KINDS[k].label}</button>)}
        </div>

        {[0, 1, 2].map((n) => {
          const day = addDays(dayStart(now), -n), end = addDays(day, 1).getTime()
          const list = events.filter((e) => ms(e.started_at) >= day.getTime() && ms(e.started_at) < end && !isActive(e))
          if (n && !list.length) return null
          return (
            <section key={n} className="day-group">
              <div className="list-head"><h2>{dayName(day, now)}</h2>{n === 0 && <button onClick={() => go('diario/' + dayKey(now))}>Diario <ChevronRight /></button>}</div>
              {list.length ? <Timeline events={list} now={now} /> : <p className="empty">Sin registros</p>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
