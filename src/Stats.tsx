import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { KINDS, isActive, feedMs, num } from './kinds'
import { Timeline } from './Diary'
import { Fab } from './Home'
import { WHO, Z, lms } from './who'
import { go, replace } from './router'
import { useStore } from './store'
import { HOUR, addDays, dayKey, dayName, dayStart, dur, fromKey, ms, useNow } from './time'
import { Choice, Page, SectionTabs } from './ui'
import { PickTime } from './Wheel'
import type { Ev, Kind } from './types'

// Lactancia y biberón comparten el verde en la app; en los gráficos hay que distinguirlos.
const tone = (k: Kind) => (k === 'bottle' ? 'blue' : KINDS[k].color)

const PATTERN: Kind[] = ['feeding', 'bottle', 'diaper', 'sleep']
const endOf = (e: Ev, now: number) => (e.ended_at ? ms(e.ended_at) : isActive(e) ? now : ms(e.started_at))

function totals(events: Ev[], day: Date, now: number) {
  const a = day.getTime(), b = addDays(day, 1).getTime()
  const own = events.filter((e) => ms(e.started_at) >= a && ms(e.started_at) < b)
  const of = (k: Kind) => own.filter((e) => e.type === k)
  return {
    feeds: of('feeding').length,
    feedMs: of('feeding').reduce((s, e) => s + feedMs(e, now), 0),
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
          return <i key={e.id} className={`mark c-${tone(e.type)}${e.type === 'sleep' ? ' long' : ''}`} style={{ left: `${((s - a) / len) * 100}%`, width: `max(5px, ${((t - s) / len) * 100}%)` }} />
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
  return <div className="summary">{x.map(([k, s]) => <span key={k} title={KINDS[k].label}><i className={'mini-icon c-' + tone(k)} role="img" aria-label={KINDS[k].label}>{KINDS[k].icon}</i>{s}</span>)}</div>
}

export function DayPage({ day: key }: { day?: string }) {
  const { events } = useStore()
  const now = useNow(30_000)
  const day = key && /^\d{4}-\d\d-\d\d$/.test(key) ? fromKey(key) : dayStart(now)
  const next = addDays(day, 1).getTime()
  const list = events.filter((e) => ms(e.started_at) >= day.getTime() && ms(e.started_at) < next)
  const move = (n: number) => replace('dia/' + dayKey(addDays(day, n)))
  return (
    <Page title="Día">
      <div className="daynav">
        <button className="round" onClick={() => move(-1)} aria-label="Día anterior"><ChevronLeft /></button>
        <PickTime className="pick" label="Elegir día" kind="date" value={day.getTime()} max={now} onPick={(t) => replace('dia/' + dayKey(t))}>{dayName(day, now)}</PickTime>
        <button className="round" disabled={next > now} onClick={() => move(1)} aria-label="Día siguiente"><ChevronRight /></button>
      </div>
      <div className="panel"><Strip events={events} day={day} now={now} show={PATTERN} /><Summary t={totals(events, day, now)} /></div>
      {list.length > 0 && <Timeline events={list} now={now} />}
      {!list.length && <p className="empty">No hay registros este día.</p>}
    </Page>
  )
}

function Columns({ name, color, data, fmt }: { name: string; color: string; data: { day: Date; v: number; label: string; short: string }[]; fmt(v: number): string }) {
  const [sel, setSel] = useState<number | null>(null)
  const max = Math.max(...data.map((d) => d.v), 1e-9)
  // Promedio de días completos y con datos: hoy todavía no terminó
  const full = data.slice(0, -1).filter((d) => d.v > 0)
  const avg = full.length ? full.reduce((a, d) => a + d.v, 0) / full.length : 0
  const head = sel === null ? (full.length ? `${fmt(avg)} por día` : 'Sin datos') : `${fmt(data[sel].v)}`
  return (
    <section className="panel">
      <div className="chart-head"><h2>{name}</h2><span><strong>{head}</strong>{sel !== null ? ` · ${data[sel].label}` : ''}</span></div>
      <div className={'cols c-' + color} onPointerLeave={() => setSel(null)}>
        {data.map((d, i) => (
          <button key={i} aria-label={`${d.label}: ${fmt(d.v)}`} aria-pressed={sel === i} onPointerEnter={() => setSel(i)} onFocus={() => setSel(i)} onClick={() => setSel(i)}>
            <i style={{ height: `calc((100% - 20px) * ${d.v / max})` }} /><span>{d.short}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

type Measure = 'weight' | 'height' | 'head'
const UNIT: Record<Measure, [string, number, number]> = { weight: ['kg', 2, 2], height: ['cm', 1, 10], head: ['cm', 1, 5] } // unidad, decimales, paso del eje

function Growth({ events, kind }: { events: Ev[]; kind: Measure }) {
  const { profile } = useStore()
  const [sel, setSel] = useState<number | null>(null)
  const [unit, dec, step] = UNIT[kind]
  const birth = fromKey(profile!.family.birth_date).getTime()
  const month = (t: number) => (t - birth) / (30.4375 * 24 * HOUR)
  const list = events.filter((e) => e.type === kind && e.data.value)
  const data = list.map((e) => ({ x: month(ms(e.started_at)), y: e.data.value! })).filter((d) => d.x >= 0 && d.x <= 24).reverse()
  const maxX = Math.min(24, Math.max(6, Math.ceil(month(Date.now())) + 1))
  const ref = WHO[kind][profile!.family.sex ?? 'M'].filter((r) => r[0] <= maxX)
  const W = 360, H = 290, L = 30, R = 24, T = 10, B = 24
  const ys = [...data.map((d) => d.y), ...ref.flatMap((r) => [lms(r, Z[3]), lms(r, Z[97])])]
  const lo = Math.floor(Math.min(...ys) / step) * step, hi = Math.ceil(Math.max(...ys) / step) * step
  const X = (x: number) => L + (Math.min(x, maxX) / maxX) * (W - L - R)
  const Y = (y: number) => T + (1 - (y - lo) / (hi - lo)) * (H - T - B)
  const path = (z: number) => ref.map((r) => `${X(r[0])},${Y(lms(r, z))}`)
  const band = (a: number, b: number) => [...path(a), ...path(b).reverse()].join(' ')
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!data.length) return
    const b = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - b.left) / b.width) * W
    setSel(data.reduce((m, d, i) => (Math.abs(X(d.x) - px) < Math.abs(X(data[m].x) - px) ? i : m), 0))
  }
  const cur = data[sel ?? data.length - 1]
  const every = maxX > 12 ? 3 : 1
  return (
    <>
      <section className="panel">
        {cur && <div className="chart-head"><h2>{num(cur.y, dec)} {unit}</h2><span>{num(cur.x, 1)} meses</span></div>}
        <svg className="line c-rose" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${KINDS[kind].label} por edad con percentiles de la OMS`} onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setSel(null)}>
          {Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step).map((v) => <g key={v}><line className="grid" x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} /><text x={L - 6} y={Y(v) + 3.5} textAnchor="end">{num(v)}</text></g>)}
          <polygon className="band" points={band(Z[3], Z[97])} /><polygon className="band" points={band(Z[15], Z[85])} />
          <polyline className="mid" points={path(0).join(' ')} />
          {([3, 15, 50, 85, 97] as const).map((p) => <text key={p} x={W - R + 4} y={Y(lms(ref.at(-1)!, Z[p])) + 3.5}>{p}</text>)}
          {Array.from({ length: Math.floor(maxX / every) + 1 }, (_, i) => i * every).map((m) => <text key={m} x={X(m)} y={H - 6} textAnchor="middle">{m}</text>)}
          <polyline points={data.map((d) => `${X(d.x)},${Y(d.y)}`).join(' ')} />
          {data.map((d, i) => <circle key={i} cx={X(d.x)} cy={Y(d.y)} r={i === sel ? 6.5 : 5} />)}
        </svg>
        <small className="source">Edad en meses. Percentiles de la OMS.</small>
      </section>
      <div className="measures">
        {list.map((e, i) => {
          const prev = list[i + 1], diff = prev ? e.data.value! - prev.data.value! : 0
          const days = prev ? Math.round((dayStart(ms(e.started_at)).getTime() - dayStart(ms(prev.started_at)).getTime()) / (24 * HOUR)) : 0
          const show = (d: number) => (d < 0 ? '−' : '+') + (kind === 'weight' && Math.abs(d) < 0.9995 ? `${num(Math.abs(d) * 1000, 0)} g` : `${num(Math.abs(d), dec)} ${unit}`)
          return (
            <button key={e.id} className="row" onClick={() => go('editar/' + e.id)}>
              <span className="row-text"><strong>{num(e.data.value!, 3)} {unit}</strong><span>{new Date(e.started_at).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })}</span></span>
              {prev && <span className="row-text delta"><strong>{show(diff)}</strong><span>en {days} {days === 1 ? 'día' : 'días'}</span></span>}
            </button>
          )
        })}
      </div>
      {!list.length && <p className="empty">Sin registros</p>}
      <Fab kind={kind} />
    </>
  )
}

export function Stats({ tab = 'patron', sub }: { tab?: string; sub?: string }) {
  const { events } = useStore()
  const now = useNow(60_000)
  const [only, setOnly] = useState<Kind | null>(null)
  const weekly = sub === 'meses'
  const days = Array.from({ length: tab === 'patron' ? 10 : weekly ? 91 : 14 }, (_, i) => addDays(dayStart(now), -i))
  const t = days.map((d) => totals(events, d, now))
  const date = (d: Date) => d.toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })
  const col = (f: (x: (typeof t)[0]) => number) => {
    const daily = days.map((day, i) => ({ day, v: f(t[i]), label: dayName(day, now), short: String(day.getDate()) }))
    if (!weekly) return daily.reverse()
    // Promedio por día de cada semana, sin contar hoy ni los días sin datos
    return Array.from({ length: 13 }, (_, w) => {
      const seg = daily.slice(w * 7, w * 7 + 7), full = seg.filter((d) => d.v > 0 && d.day < dayStart(now))
      const from = seg.at(-1)!.day
      return { day: from, v: full.length ? full.reduce((a, d) => a + d.v, 0) / full.length : 0, label: `por día, ${date(from)} al ${date(seg[0].day)}`, short: w % 3 === 0 ? date(from) : '' }
    }).reverse()
  }
  const measure = (['weight', 'height', 'head'] as Measure[]).find((k) => k === sub) ?? 'weight'

  return (
    <Page title="Salud y estadísticas">
      <SectionTabs at={tab === 'crecimiento' ? 'crecimiento' : 'rutina'} />
      {tab !== 'crecimiento' && <Choice value={weekly ? 'tendencias/meses' : tab} options={[['patron', 'Día a día'], ['tendencias', '14 días'], ['tendencias/meses', '3 meses']]} onChange={(v) => replace('stats/' + v)} />}

      {tab === 'patron' && <>
        <div className="legend">{PATTERN.map((k) => (
          <button key={k} className={'c-' + tone(k)} aria-pressed={only === k} onClick={() => setOnly(only === k ? null : k)}><i />{KINDS[k].label}</button>))}</div>
        {days.map((d, i) => (
          <button key={i} className="panel day" onClick={() => go('dia/' + dayKey(d))}>
            <h2>{dayName(d, now)} <ChevronRight /></h2>
            <Strip events={events} day={d} now={now} show={only ? [only] : PATTERN} />
            <Summary t={t[i]} />
          </button>
        ))}
      </>}

      {tab === 'tendencias' && <>
        <Columns name="Biberón" color="blue" data={col((x) => x.ml)} fmt={(v) => `${num(v, 0)} ml`} />
        <Columns name="Tomas de pecho" color="green" data={col((x) => x.feeds)} fmt={(v) => `${num(v, 1)} tomas`} />
        <Columns name="Tiempo de pecho" color="green" data={col((x) => x.feedMs)} fmt={dur} />
        <Columns name="Pañales" color="amber" data={col((x) => x.diapers)} fmt={(v) => num(v, 1)} />
        <Columns name="Sueño" color="violet" data={col((x) => x.sleepMs / HOUR)} fmt={(v) => dur(v * HOUR)} />
      </>}

      {tab === 'crecimiento' && <>
        <Choice value={measure} options={[['weight', 'Peso'], ['height', 'Largo'], ['head', 'Cabeza']]} onChange={(k) => replace('stats/crecimiento/' + k)} />
        <Growth key={measure} events={events} kind={measure} />
      </>}
    </Page>
  )
}
