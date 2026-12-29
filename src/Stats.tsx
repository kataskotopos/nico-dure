import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { KINDS, isActive, num, sideMs } from './kinds'
import { Row } from './Home'
import { go, replace } from './router'
import { useStore } from './store'
import { HOUR, addDays, dayKey, dayName, dayStart, dur, fromKey, ms, useNow } from './time'
import { Choice, Field, Page } from './ui'
import type { Ev, Kind } from './types'

const PATTERN: Kind[] = ['feeding', 'bottle', 'diaper', 'sleep']
const endOf = (e: Ev, now: number) => (e.ended_at ? ms(e.ended_at) : isActive(e) ? now : ms(e.started_at))

function totals(events: Ev[], day: Date, now: number) {
  const a = day.getTime(), b = addDays(day, 1).getTime()
  const own = events.filter((e) => ms(e.started_at) >= a && ms(e.started_at) < b)
  const of = (k: Kind) => own.filter((e) => e.type === k)
  return {
    feeds: of('feeding').length,
    feedMs: of('feeding').reduce((s, e) => s + sideMs(e, 'L', now) + sideMs(e, 'R', now), 0),
    bottles: of('bottle').length,
    ml: of('bottle').reduce((s, e) => s + (e.data.ml ?? 0), 0),
    diapers: of('diaper').length,
    // El sueño que cruza la medianoche se reparte entre los dos días
    sleepMs: events.filter((e) => e.type === 'sleep').reduce((s, e) => s + Math.max(0, Math.min(b, endOf(e, now)) - Math.max(a, ms(e.started_at))), 0),
  }
}

function Strip({ events, day, now, show }: { events: Ev[]; day: Date; now: number; show: Kind[] }) {
  const a = day.getTime(), b = addDays(day, 1).getTime(), len = b - a
  const marks = events.filter((e) => show.includes(e.type) && ms(e.started_at) < b && endOf(e, now) >= a)
  return (
    <div className="strip-wrap">
      <div className="strip">
        {[6, 12, 18].map((h) => <i key={h} className="tick" style={{ left: `${(h / 24) * 100}%` }} />)}
        {now > a && now < b && <i className="future" style={{ left: `${((now - a) / len) * 100}%` }} />}
        {marks.sort((x) => (x.type === 'sleep' ? -1 : 1)).map((e) => {
          const s = Math.max(a, ms(e.started_at)), t = Math.min(b, endOf(e, now))
          return <i key={e.id} className={`mark c-${KINDS[e.type].color}${e.type === 'sleep' ? ' long' : ''}`} style={{ left: `${((s - a) / len) * 100}%`, width: `max(5px, ${((t - s) / len) * 100}%)` }} />
        })}
      </div>
      <div className="axis">{['0', '6', '12', '18', '24'].map((h) => <span key={h}>{h} h</span>)}</div>
    </div>
  )
}

function Summary({ t }: { t: ReturnType<typeof totals> }) {
  const x = [
    ['feeding', `${t.feeds} ${t.feeds === 1 ? 'toma' : 'tomas'}${t.feedMs ? ` · ${dur(t.feedMs)}` : ''}`],
    ['bottle', `${t.bottles} · ${num(t.ml)} ml`],
    ['diaper', `${t.diapers}`],
    ['sleep', t.sleepMs ? dur(t.sleepMs) : '0 h'],
  ] as [Kind, string][]
  return <div className="summary">{x.map(([k, s]) => <span key={k} title={KINDS[k].label}><i className={'mini-icon c-' + KINDS[k].color} role="img" aria-label={KINDS[k].label}>{KINDS[k].icon}</i>{s}</span>)}</div>
}

export function Diary({ day: key }: { day?: string }) {
  const { events } = useStore()
  const now = useNow(30_000)
  const day = key && /^\d{4}-\d\d-\d\d$/.test(key) ? fromKey(key) : dayStart(now)
  const next = addDays(day, 1).getTime()
  const list = events.filter((e) => ms(e.started_at) >= day.getTime() && ms(e.started_at) < next)
  const move = (n: number) => replace('diario/' + dayKey(addDays(day, n)))
  return (
    <Page title="Diario">
      <div className="daynav">
        <button className="round" onClick={() => move(-1)} aria-label="Día anterior"><ChevronLeft /></button>
        <label>{dayName(day, now)}<input type="date" aria-label="Elegir día" value={dayKey(day)} max={dayKey(now)} onChange={(e) => e.target.value && replace('diario/' + e.target.value)} /></label>
        <button className="round" disabled={next > now} onClick={() => move(1)} aria-label="Día siguiente"><ChevronRight /></button>
      </div>
      <div className="panel"><Strip events={events} day={day} now={now} show={PATTERN} /><Summary t={totals(events, day, now)} /></div>
      {list.map((e) => <Row key={e.id} e={e} now={now} />)}
      {!list.length && <p className="empty">No hay registros este día.</p>}
    </Page>
  )
}

type Pt = { x: number; y: number; label: string }

function Columns({ name, color, data, fmt }: { name: string; color: string; data: { day: Date; v: number }[]; fmt(v: number): string }) {
  const [sel, setSel] = useState<number | null>(null)
  const max = Math.max(...data.map((d) => d.v), 1e-9)
  // Promedio de días completos y con datos: hoy todavía no terminó
  const full = data.slice(0, -1).filter((d) => d.v > 0)
  const avg = full.length ? full.reduce((a, d) => a + d.v, 0) / full.length : 0
  const head = sel === null ? (full.length ? `${fmt(avg)} por día` : 'Sin datos') : `${fmt(data[sel].v)}`
  return (
    <section className="panel">
      <div className="chart-head"><h2>{name}</h2><span><strong>{head}</strong>{sel !== null ? ` · ${dayName(data[sel].day)}` : ''}</span></div>
      <div className={'cols c-' + color} onPointerLeave={() => setSel(null)}>
        {data.map((d, i) => (
          <button key={i} aria-label={`${dayName(d.day)}: ${fmt(d.v)}`} aria-pressed={sel === i} onPointerEnter={() => setSel(i)} onFocus={() => setSel(i)} onClick={() => setSel(i)}>
            <i style={{ height: `calc((100% - 20px) * ${d.v / max})` }} /><span>{d.day.getDate()}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function Line({ name, unit, dec, data }: { name: string; unit: string; dec: number; data: Pt[] }) {
  const [sel, setSel] = useState<number | null>(null)
  const W = 340, H = 150, L = 34, R = 14, T = 14, B = 22
  const xs = data.map((d) => d.x), ys = data.map((d) => d.y)
  const x0 = Math.min(...xs), x1 = Math.max(...xs), lo = Math.floor(Math.min(...ys)), hi = Math.max(Math.ceil(Math.max(...ys)), lo + 1)
  const X = (x: number) => (x1 === x0 ? (L + W - R) / 2 : L + ((x - x0) / (x1 - x0)) * (W - L - R))
  const Y = (y: number) => T + (1 - (y - lo) / (hi - lo)) * (H - T - B)
  const cur = data[sel ?? data.length - 1]
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - b.left) / b.width) * W
    setSel(data.reduce((m, d, i) => (Math.abs(X(d.x) - px) < Math.abs(X(data[m].x) - px) ? i : m), 0))
  }
  return (
    <section className="panel">
      <div className="chart-head"><h2>{name}</h2><span><strong>{num(cur.y, dec)} {unit}</strong> · {cur.label}</span></div>
      <svg className="line c-rose" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Evolución de ${name}`} onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setSel(null)}>
        {[lo, (lo + hi) / 2, hi].map((v) => <g key={v}><line className="grid" x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} /><text x={L - 6} y={Y(v) + 3.5} textAnchor="end">{num(v, 1)}</text></g>)}
        <text x={X(x0)} y={H - 5} textAnchor={x0 === x1 ? 'middle' : 'start'}>{data[0].label}</text>
        {x1 > x0 && <text x={X(x1)} y={H - 5} textAnchor="end">{data.at(-1)!.label}</text>}
        {sel !== null && <line className="cross" x1={X(cur.x)} x2={X(cur.x)} y1={T} y2={H - B} />}
        <polyline points={data.map((d) => `${X(d.x)},${Y(d.y)}`).join(' ')} />
        {data.map((d, i) => <circle key={i} cx={X(d.x)} cy={Y(d.y)} r={i === (sel ?? data.length - 1) ? 5.5 : 4} />)}
      </svg>
    </section>
  )
}

export function Stats({ tab = 'patron' }: { tab?: string }) {
  const { events } = useStore()
  const now = useNow(60_000)
  const [only, setOnly] = useState<Kind | null>(null)
  const days = Array.from({ length: 14 }, (_, i) => addDays(dayStart(now), -i))
  const t = days.map((d) => totals(events, d, now))
  const col = (f: (x: (typeof t)[0]) => number) => days.map((day, i) => ({ day, v: f(t[i]) })).reverse()
  const pts = (k: Kind) => events.filter((e) => e.type === k && e.data.value).map((e) => ({
    x: ms(e.started_at), y: e.data.value!, label: new Date(e.started_at).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }) })).reverse()
  const growth = [['weight', 'kg', 3], ['height', 'cm', 1]] as [Kind, string, number][]

  return (
    <Page title="Estadísticas">
      <Choice value={tab} options={[['patron', 'Patrón'], ['tendencias', 'Tendencias'], ['crecimiento', 'Crecimiento']]} onChange={(v) => replace('stats/' + v)} />

      {tab === 'patron' && <>
        <div className="legend">{PATTERN.map((k) => (
          <button key={k} className={'c-' + KINDS[k].color} aria-pressed={only === k} onClick={() => setOnly(only === k ? null : k)}><i />{KINDS[k].label}</button>))}</div>
        {days.slice(0, 10).map((d, i) => (
          <button key={i} className="panel day" onClick={() => go('diario/' + dayKey(d))}>
            <h2>{dayName(d, now)} <ChevronRight /></h2>
            <Strip events={events} day={d} now={now} show={only ? [only] : PATTERN} />
            <Summary t={t[i]} />
          </button>
        ))}
      </>}

      {tab === 'tendencias' && <>
        <p className="help">Últimos 14 días. El promedio no cuenta hoy ni los días sin registros. Tocá una barra para ver el día.</p>
        <Columns name="Biberón" color="blue" data={col((x) => x.ml)} fmt={(v) => `${num(v, 0)} ml`} />
        <Columns name="Tomas de pecho" color="green" data={col((x) => x.feeds)} fmt={(v) => `${num(v, 1)} tomas`} />
        <Columns name="Tiempo de pecho" color="green" data={col((x) => x.feedMs)} fmt={dur} />
        <Columns name="Pañales" color="amber" data={col((x) => x.diapers)} fmt={(v) => num(v, 1)} />
        <Columns name="Sueño" color="violet" data={col((x) => x.sleepMs / HOUR)} fmt={(v) => dur(v * HOUR)} />
      </>}

      {tab === 'crecimiento' && growth.map(([k, unit, dec]) => {
        const data = pts(k)
        return (
          <Field key={k} label={KINDS[k].label}>
            {data.length > 0 && <Line name={KINDS[k].label} unit={unit} dec={dec} data={data} />}
            {events.filter((e) => e.type === k).slice(0, 12).map((e) => (
              <button key={e.id} className="plain" onClick={() => go('editar/' + e.id)}><span>{dayName(new Date(e.started_at), now)}</span><strong>{num(e.data.value ?? 0, dec)} {unit}</strong></button>))}
            <button className="chip center" onClick={() => go('nuevo/' + k)}>+ Agregar {KINDS[k].label.toLowerCase()}</button>
          </Field>
        )
      })}
    </Page>
  )
}
