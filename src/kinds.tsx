import { Bath, CircleDashed, Moon, Pill, Ruler, Scale, Soup, StickyNote, Stethoscope, Syringe, Thermometer } from 'lucide-react'
import type { ReactNode } from 'react'
import { dur, hhmm, ms } from './time'
import type { Ev, Kind, Side } from './types'

const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>
)
const Feeding = svg(<><circle cx="12" cy="5" r="3" /><path d="M7.5 10.5C5 12 4 15 4 17.5 4 20 6 21 8.500 21h7c2.500 0 4.500-1 4.500-3.500 0-2.500-1-5.500-3.500-7" /><circle cx="14.500" cy="14" r="2.500" /><path d="M12.300 15.500C10 17.500 8.500 17 7.500 16M9 21c3 0 6-1 7.500-4" /></>)
const Bottle = svg(<g transform="rotate(35 12 12)"><path d="M10.500 5.500V4a1.500 1.500 0 0 1 3 0v1.500" /><rect x="7.500" y="5.500" width="9" height="3" rx="1" /><path d="M8 8.500v11a2.500 2.500 0 0 0 2.500 2.500h3a2.500 2.500 0 0 0 2.500-2.500v-11M8 12.500h3M8 15.500h3M8 18.500h3" /></g>)
const Diaper = svg(<><path d="M3 6h18v4c0 5-4 8.500-6 8.500H9C7 18.500 3 15 3 10Z" /><path d="M3 10h18M3.500 12.500c3.500 0 5.500 2.500 5.500 6M20.500 12.500c-3.500 0-5.500 2.500-5.500 6" /></>)

const Pump = svg(<><path d="M4 4l6 4v4L4 9ZM10 9h4M14 7h4v5h-4zM8 21h9l-1-7H9ZM12 12v2" /></>)

export interface KindInfo { label: string; icon: ReactNode; color: string }
const lu = { strokeWidth: 1.8 } as const
export const KINDS: Record<Kind, KindInfo> = {
  feeding: { label: 'Lactancia', icon: Feeding, color: 'green' },
  bottle: { label: 'Biberón', icon: Bottle, color: 'green' },
  diaper: { label: 'Pañal', icon: Diaper, color: 'amber' },
  med: { label: 'Medicación', icon: <Pill {...lu} />, color: 'teal' },
  sleep: { label: 'Sueño', icon: <Moon {...lu} />, color: 'violet' },
  solids: { label: 'Sólidos', icon: <Soup {...lu} />, color: 'green' },
  temp: { label: 'Temperatura', icon: <Thermometer {...lu} />, color: 'teal' },
  bath: { label: 'Baño', icon: <Bath {...lu} />, color: 'violet' },
  weight: { label: 'Peso', icon: <Scale {...lu} />, color: 'rose' },
  height: { label: 'Largo', icon: <Ruler {...lu} />, color: 'rose' },
  head: { label: 'Cabeza', icon: <CircleDashed {...lu} />, color: 'rose' },
  pump: { label: 'Bombeo', icon: Pump, color: 'green' },
  note: { label: 'Nota', icon: <StickyNote {...lu} />, color: 'gray' },
  turno: { label: 'Turno', icon: <Stethoscope {...lu} />, color: 'blue' },
  vacuna: { label: 'Vacuna', icon: <Syringe {...lu} />, color: 'teal' },
}
export const GROUPS: [string, Kind[]][] = [
  ['Alimento', ['feeding', 'bottle', 'solids', 'pump']],
  ['Cuidados', ['diaper', 'sleep', 'bath']],
  ['Salud', ['med', 'temp']],
  ['Crecimiento', ['weight', 'height', 'head']],
  ['Otros', ['note']],
]
export const ALL = GROUPS.flatMap(([, k]) => k)

export const num = (n: number, dec = 2) => n.toLocaleString('es-AR', { maximumFractionDigits: dec })
export const sideName: Record<Side, string> = { L: 'Izquierdo', R: 'Derecho' }
// 'limpio' ya no se ofrece al cargar; queda para mostrar registros que lo tengan.
export const DIAPER = { mojado: 'Mojado', sucio: 'Sucio', mixto: 'Mixto', limpio: 'Limpio' } as const

const drop = 'M12 3s6 6.2 6 10.5a6 6 0 0 1-12 0C6 9.2 12 3 12 3Z'
const poop = 'M12.5 3c.6 2-3.5 2.6-3.5 5.2 0 .3 0 .5.1.8H9a2.9 2.9 0 0 0-2.2 4.8A3.7 3.7 0 0 0 6.900 21h10.200a3.700 3.700 0 0 0 .1-7.200A2.900 2.900 0 0 0 15 9c.7-2.500-.3-4.900-2.500-6Z'
export const DIAPER_ICON = {
  mojado: svg(<path d={drop} />),
  sucio: svg(<path d={poop} />),
  mixto: svg(<><path d={drop} transform="translate(-2.6 -1) scale(.68)" /><path d={poop} transform="translate(8.2 7.800) scale(.68)" /></>),
}

export const isActive = (e: Ev) => !e.ended_at && (e.type === 'feeding' || e.type === 'sleep')

/** ms acumulados por lado, contando el tramo que está corriendo */
export function sideMs(e: Ev, side: Side, now: number) {
  if (!e.data.segments) return (side === 'L' ? e.data.l ?? 0 : e.data.r ?? 0) * 1000
  return e.data.segments.filter((s) => s.side === side).reduce((a, s) => a + Math.max(0, (s.end ?? now) - s.start), 0)
}
/** Duración total de la toma */
export const feedMs = (e: Ev, now: number) => sideMs(e, 'L', now) + sideMs(e, 'R', now) + (e.data.both ?? 0) * 1000
export const running = (e: Ev) => e.data.segments?.find((s) => s.end === null)?.side ?? null
export const lastSide = (e: Ev): Side | undefined => e.data.last ?? e.data.segments?.at(-1)?.side

export function title(e: Ev) {
  if (e.type === 'diaper' && e.data.state) return `Pañal ${e.data.state}`
  if (e.type === 'bottle') return e.data.milk === 'materna' ? 'Leche materna' : 'Fórmula'
  if (e.type === 'med' && e.data.name) return e.data.name
  return KINDS[e.type].label
}

const short = (t: number) => (t < 60_000 ? `${Math.round(t / 1000)} s` : dur(t))

export function detail(e: Ev, now: number): string {
  const d = e.data
  switch (e.type) {
    case 'feeding': {
      const l = sideMs(e, 'L', now), r = sideMs(e, 'R', now)
      return [l > 0 && `Izq ${short(l)}`, r > 0 && `Der ${short(r)}`, d.both && `Ambos ${short(d.both * 1000)}`].filter(Boolean).join(' + ') || (d.both === 0 ? 'Ambos' : lastSide(e) ? sideName[lastSide(e)!] : '')
    }
    case 'sleep': return e.ended_at ? `${dur(ms(e.ended_at) - ms(e.started_at))} · hasta ${hhmm(e.ended_at)}` : 'Durmiendo'
    case 'head': return `${num(d.value ?? 0, 1)} cm`
    case 'pump':
    case 'bottle': return d.ml ? `${num(d.ml)} ml` : ''
    case 'med': return [d.dose, d.every && `próxima ${hhmm(ms(e.started_at) + d.every * 3_600_000)}`].filter(Boolean).join(' · ')
    case 'solids': return d.name ?? ''
    case 'temp': return `${num(d.value ?? 0, 1)} °C`
    case 'weight': return `${num(d.value ?? 0, 3)} kg`
    case 'height': return `${num(d.value ?? 0, 1)} cm`
    default: return ''
  }
}
