import { ChevronLeft, Minus, Plus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { KINDS } from './kinds'
import { back, replace } from './router'
import { MIN, hhmm, toInput, dayName, useNow } from './time'
import type { Kind } from './types'

export const Icon = ({ kind }: { kind: Kind }) => <span className={'icon c-' + KINDS[kind].color}>{KINDS[kind].icon}</span>

export function Page({ title, kind, children, footer, sub, action }: { action?: ReactNode; title: string; kind?: Kind; sub?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className={'page' + (kind ? ' c-' + KINDS[kind].color : '')}>
      <header className="bar">
        <button className="round" onClick={back} aria-label="Volver"><ChevronLeft /></button>
        <h1>{kind && <span className="bar-icon">{KINDS[kind].icon}</span>}{title}</h1>
        {action || <span className="bar-pad" />}
      </header>
      {sub}
      <main className="body">{children}</main>
      {footer && <footer className="foot">{footer}</footer>}
    </div>
  )
}

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <section className="field"><h2>{label}</h2>{children}</section>
)

export function Choice<T extends string>({ value, options, onChange, grid, disabled }: {
  value: T | undefined; options: [T, string, ReactNode?][]; onChange(v: T): void; grid?: boolean; disabled?: boolean
}) {
  return (
    <div className={'choice' + (grid ? ' grid' : '')} role="radiogroup">
      {options.map(([v, l, icon]) => (
        <button key={v} role="radio" aria-checked={v === value} disabled={disabled} onClick={() => onChange(v)}>{icon}{l}</button>
      ))}
    </div>
  )
}

export const Chips = ({ items, value, onPick }: { items: string[]; value?: string; onPick(v: string): void }) =>
  items.length ? (
    <div className="chips">{items.map((i) => <button key={i} className="chip" aria-pressed={i === value} onClick={() => onPick(i)}>{i}</button>)}</div>
  ) : null

const SECTION = { pediatra: 'pediatra', salud: 'ficha', crecimiento: 'stats/crecimiento', rutina: 'stats/patron' } as const

/** Salud y estadísticas comparten sección: estas son sus solapas */
export const SectionTabs = ({ at }: { at: keyof typeof SECTION }) => (
  <div className="tabs"><Choice value={at} options={[['pediatra', 'Pediatra'], ['salud', 'Salud'], ['crecimiento', 'Crecimiento'], ['rutina', 'Rutina']]} onChange={(v) => replace(SECTION[v])} /></div>
)

/** null = "ahora" (se resuelve al guardar, no al abrir la pantalla) */
export function When({ value, onChange }: { value: number | null; onChange(t: number | null): void }) {
  const now = useNow(10_000)
  const t = value ?? now
  return (
      <label className="input when">
        <span>{dayName(new Date(t), now)}, {hhmm(t)}</span>
        <input type="datetime-local" aria-label="Fecha y hora" value={toInput(t)} max={toInput(now + 10 * MIN)}
          onChange={(e) => { const v = Date.parse(e.target.value); if (!isNaN(v)) onChange(v) }} />
      </label>
  )
}

export const parseNum = (s: string) => { const n = Number(s.trim().replace(',', '.')); return s.trim() && isFinite(n) ? n : undefined }

export function Stepper({ value, onChange, step, unit, label, placeholder, dec = 0 }: {
  value: number | undefined; onChange(n: number | undefined): void; step: number; unit: string; label: string; placeholder?: string; dec?: number
}) {
  const show = (n?: number) => (n === undefined ? '' : String(n).replace('.', ','))
  const [text, setText] = useState(show(value))
  useEffect(() => { if (parseNum(text) !== value) setText(show(value)) }, [value])
  const move = (d: number) => onChange(Math.max(0, Number(((value ?? 0) + d).toFixed(dec))))
  return (
    <div className="stepper">
      <button onClick={() => move(-step)} aria-label={`Menos ${label}`}><Minus /></button>
      <label>
        <input inputMode={dec ? 'decimal' : 'numeric'} aria-label={label} value={text} placeholder={placeholder ?? '0'}
          size={Math.max(2, (text || placeholder || '0').length)} onFocus={(e) => e.target.select()}
          onChange={(e) => { setText(e.target.value); onChange(parseNum(e.target.value)) }} />
        <span>{unit}</span>
      </label>
      <button onClick={() => move(step)} aria-label={`Más ${label}`}><Plus /></button>
    </div>
  )
}

export function Note({ value, onChange, open: init }: { value: string; onChange(s: string): void; open?: boolean }) {
  const [open, setOpen] = useState(init || !!value)
  return open
    ? <textarea className="input" rows={3} maxLength={2000} aria-label="Comentario" autoFocus={!init && !value} value={value} placeholder="Comentario" onChange={(e) => onChange(e.target.value)} />
    : <button className="chip center" onClick={() => setOpen(true)}>+ Comentario</button>
}
