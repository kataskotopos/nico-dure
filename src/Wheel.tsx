import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { HOUR, MIN, addDays, dayKey, dayStart } from './time'

const H = 40, STEP = Math.PI / 9, R = H / STEP // alto del renglón y curva de la rueda
const DAYS = 366, DAY = 24 * HOUR
type Col = { label: string; items: string[]; loop?: number; width: string; align?: string }
type Wheels = { cols: Col[]; read(i: number[]): number; write(t: number): number[] }

const cap = (s: string) => s[0].toUpperCase() + s.slice(1).replace('.', '')
const name = (d: Date, o: Intl.DateTimeFormatOptions) => cap(d.toLocaleDateString('es-AR', o))
const two = (n: number) => Array.from({ length: n }, (_, i) => String(i).padStart(2, '0'))

/** Día, hora y minutos: un año para atrás y, si se puede, uno para adelante */
function dayAndTime(value: number, max?: number): Wheels {
  const now = Date.now(), first = addDays(dayStart(Math.min(value, now)), -DAYS), today = dayKey(now)
  // Con tope se ven unos días más, apagados, para que la rueda no termine de golpe
  const last = addDays(dayStart(Math.max(value, max ?? now)), max ? 4 : DAYS)
  const days: Date[] = []
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d)
  const at = new Map(days.map((d, i) => [dayKey(d), i]))
  return {
    cols: [
      { label: 'Día', width: '1fr', align: 'end', items: days.map((d) => (dayKey(d) === today ? 'hoy' : `${name(d, { weekday: 'short' })} ${name(d, { month: 'short' })} ${d.getDate()}`)) },
      { label: 'Hora', width: '64px', loop: 9, items: two(24) },
      { label: 'Minutos', width: '72px', loop: 5, items: two(60) },
    ],
    read: ([d, h, m]) => new Date(days[d].getFullYear(), days[d].getMonth(), days[d].getDate(), h, m).getTime(),
    write: (t) => { const d = new Date(t); return [at.get(dayKey(d)) ?? 0, d.getHours(), d.getMinutes()] },
  }
}

/** Solo fecha: día, mes y año */
function dateOnly(value: number, max?: number): Wheels {
  const y = new Date().getFullYear(), from = Math.min(new Date(value).getFullYear(), y - 6), to = max ? y : Math.max(new Date(value).getFullYear(), y + 15)
  return {
    cols: [
      { label: 'Día', width: '64px', loop: 7, items: Array.from({ length: 31 }, (_, i) => String(i + 1)) },
      { label: 'Mes', width: '1fr', loop: 11, items: Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString('es-AR', { month: 'long' })) },
      { label: 'Año', width: '84px', items: Array.from({ length: to - from + 1 }, (_, i) => String(from + i)) },
    ],
    read: ([d, m, a]) => new Date(from + a, m, Math.min(d + 1, new Date(from + a, m + 1, 0).getDate())).getTime(),
    write: (t) => { const d = new Date(t); return [d.getDate() - 1, d.getMonth(), d.getFullYear() - from] },
  }
}

/** Solo minutos: cuánto duró */
const minutes = (value: number): Wheels => ({
  cols: [{ label: 'Minutos', width: '1fr', items: Array.from({ length: Math.max(120, Math.floor(value / MIN)) + 1 }, (_, i) => `${i} min`) }],
  read: ([m]) => m * MIN, write: (t) => [Math.floor(t / MIN)],
})
type PickKind = 'time' | 'date' | 'minutes'
const WHEELS = { time: dayAndTime, date: dateOnly, minutes }

function Dialog({ value, max, kind, onPick, onClose }: { value: number; max?: number; kind: PickKind; onPick(t: number): void; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null), els = useRef<(HTMLDivElement | null)[]>([]), ok = useRef<HTMLButtonElement>(null), timer = useRef(0), touching = useRef(false)
  const [w] = useState(() => WHEELS[kind](value, max)), date = kind === 'date'
  const row = (c: number) => Math.min(w.cols[c].items.length * (w.cols[c].loop ?? 1) - 1, Math.max(0, Math.round(els.current[c]!.scrollTop / H)))
  const index = () => w.cols.map((col, c) => row(c) % col.items.length)
  const future = (t: number) => !!max && t > max
  const fixed = () => {
    const t = w.read(index()), now = Date.now()
    if (!future(t)) return t
    if (date || dayStart(t) > dayStart(max!)) return now
    // Pasada la medianoche, las 23:50 son las de ayer. Si falta menos, se espera: capaz movió primero los minutos
    return t - now > DAY / 2 ? t - DAY : t
  }

  /** Curva los renglones cercanos al centro y apaga los que quedan después del tope */
  const paint = () => {
    const now = index()
    ok.current!.disabled = future(fixed())
    w.cols.forEach((col, c) => {
      const el = els.current[c]!, pos = el.scrollTop / H, mid = row(c), list = el.children[0].children
      for (let r = Math.max(0, mid - 5); r <= Math.min(list.length - 1, mid + 5); r++) {
        const d = r - pos, a = Math.max(-1.5, Math.min(1.5, d * STEP)), s = (list[r] as HTMLElement).firstElementChild as HTMLElement
        const off = max && w.read(now.map((x, k) => (k === c ? r % col.items.length : k > c && !date ? 0 : x))) > max
        s.style.transform = `translateY(${R * Math.sin(a) - d * H}px) rotateX(${-a}rad)`
        s.style.opacity = String((Math.abs(d) < 0.5 ? 1 : 0.6 * Math.cos(a)) * (off ? 0.35 : 1))
      }
      el.setAttribute('aria-valuenow', String(now[c])); el.setAttribute('aria-valuetext', col.items[now[c]])
    })
  }
  const go = (c: number, r: number, smooth = true) => els.current[c]!.scrollTo({ top: r * H, behavior: smooth ? 'smooth' : 'instant' })
  /** Al frenar: si quedó en un momento que no va, vuelve; y las que giran sin fin se recentran */
  const settle = () => {
    if (touching.current || !els.current[0]) return
    const want = w.write(fixed())
    w.cols.forEach((col, c) => {
      const n = col.items.length, r = row(c), i = r % n
      if (i !== want[c]) go(c, r - i + want[c])
      else if (col.loop && (r < n || r >= n * (col.loop - 1))) go(c, n * (col.loop >> 1) + i, false)
    })
  }
  const later = () => { clearTimeout(timer.current); timer.current = window.setTimeout(settle, 160) }

  useLayoutEffect(() => {
    ref.current!.showModal()
    ref.current!.focus() // si no, iOS le dibuja el foco a la primera rueda
    w.write(value).forEach((i, c) => go(c, w.cols[c].items.length * ((w.cols[c].loop ?? 1) >> 1) + i, false))
    paint()
    return () => clearTimeout(timer.current)
  }, [])

  return (
    <dialog ref={ref} tabIndex={-1} className="wheel" aria-label={kind === 'minutes' ? 'Elegir minutos' : 'Elegir fecha y hora'} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
      <div>
        <div className="wheels" style={{ gridTemplateColumns: w.cols.map((c) => c.width).join(' ') }}
          onTouchStart={() => { touching.current = true }} onTouchEnd={() => { touching.current = false; later() }} onTouchCancel={() => { touching.current = false; later() }}>
          {w.cols.map((col, c) => (
            <div key={col.label} ref={(el) => { els.current[c] = el }} role="spinbutton" tabIndex={0} aria-label={col.label} style={{ textAlign: col.align as 'end' }}
              onScroll={() => { paint(); later() }}
              onKeyDown={(e) => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (d) { e.preventDefault(); go(c, row(c) + d) } }}>
              <ul role="presentation">{Array.from({ length: col.loop ?? 1 }, (_, k) => col.items.map((x, i) => <li key={k + '-' + i} onClick={() => go(c, k * col.items.length + i)}><span>{x}</span></li>))}</ul>
            </div>
          ))}
        </div>
        <footer><button onClick={() => ref.current!.close()}>Cancelar</button><button ref={ok} onClick={() => { const t = fixed(); if (future(t)) return; onPick(t); ref.current!.close() }}>Seleccionar</button></footer>
      </div>
    </dialog>
  )
}

/** Botón que muestra una fecha y abre la rueda para cambiarla */
export function PickTime({ label, value, max, kind = 'time', className = 'input when', children, onPick }: { label: string; value: number; max?: number; kind?: PickKind; className?: string; children: ReactNode; onPick(t: number): void }) {
  const [open, setOpen] = useState(false)
  // El minuto que ya estaba puesto puede venir con segundos: si no lo mueven, no se toca
  const pick = (t: number) => onPick(t === Math.floor(value / MIN) * MIN ? value : t)
  return <>
    <button type="button" className={className} aria-label={label} onClick={() => setOpen(true)}>{children}</button>
    {open && <Dialog value={value} max={max} kind={kind} onPick={pick} onClose={() => setOpen(false)} />}
  </>
}
