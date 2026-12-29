import { Bath, Moon, Pill, Ruler, Scale, Soup, StickyNote, Thermometer } from 'lucide-react'
import type { ReactNode } from 'react'
import { dur, hhmm, ms } from './time'
import type { Ev, Kind, Side } from './types'

const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>
)
const Feeding = svg(<><circle cx="12" cy="5" r="3" /><path d="M7.5 10.5C5 12 4 15 4 17.5 4 20 6 21 8.500 21h7c2.500 0 4.500-1 4.500-3.500 0-2.500-1-5.500-3.500-7" /><circle cx="14.500" cy="14" r="2.500" /><path d="M12.300 15.500C10 17.500 8.500 17 7.500 16M9 21c3 0 6-1 7.500-4" /></>)
const Bottle = svg(<g transform="rotate(35 12 12)"><path d="M10.500 5.500V4a1.500 1.500 0 0 1 3 0v1.500" /><rect x="7.500" y="5.500" width="9" height="3" rx="1" /><path d="M8 8.500v11a2.500 2.500 0 0 0 2.500 2.500h3a2.500 2.500 0 0 0 2.500-2.500v-11M8 12.500h3M8 15.500h3M8 18.500h3" /></g>)
const Diaper = svg(<><path d="M3 6h18v4c0 5-4 8.500-6 8.500H9C7 18.500 3 15 3 10Z" /><path d="M3 10h18M3.500 12.500c3.500 0 5.500 2.500 5.500 6M20.500 12.500c-3.500 0-5.500 2.500-5.500 6" /></>)

export interface KindInfo { label: string; icon: ReactNode; color: string }
const lu = { strokeWidth: 1.8 } as const
export const KINDS: Record<Kind, KindInfo> = {
  feeding: { label: 'Lactancia', icon: Feeding, color: 'green' },
  bottle: { label: 'Biberón', icon: Bottle, color: 'blue' },
  diaper: { label: 'Pañal', icon: Diaper, color: 'amber' },
  med: { label: 'Medicación', icon: <Pill {...lu} />, color: 'teal' },
  sleep: { label: 'Sueño', icon: <Moon {...lu} />, color: 'violet' },
  solids: { label: 'Sólidos', icon: <Soup {...lu} />, color: 'green' },
  temp: { label: 'Temperatura', icon: <Thermometer {...lu} />, color: 'teal' },
  bath: { label: 'Baño', icon: <Bath {...lu} />, color: 'violet' },
  weight: { label: 'Peso', icon: <Scale {...lu} />, color: 'rose' },
  height: { label: 'Largo', icon: <Ruler {...lu} />, color: 'rose' },
  note: { label: 'Nota', icon: <StickyNote {...lu} />, color: 'gray' },
}
export const MAIN: Kind[] = ['feeding', 'bottle', 'diaper', 'med']
export const MORE: Kind[] = ['sleep', 'solids', 'temp', 'bath', 'weight', 'height', 'note']

export const num = (n: number, dec = 2) => n.toLocaleString('es-AR', { maximumFractionDigits: dec })
export const sideName: Record<Side, string> = { L: 'Izquierdo', R: 'Derecho' }
export const DIAPER = { mojado: 'Mojado', sucio: 'Sucio', mixto: 'Mixto', limpio: 'Limpio' } as const

export const isActive = (e: Ev) => !e.ended_at && (e.type === 'feeding' || e.type === 'sleep')

/** ms acumulados por lado, contando el tramo que está corriendo */
export function sideMs(e: Ev, side: Side, now: number) {
  if (!e.data.segments) return (side === 'L' ? e.data.l ?? 0 : e.data.r ?? 0) * 1000
  return e.data.segments.filter((s) => s.side === side).reduce((a, s) => a + Math.max(0, (s.end ?? now) - s.start), 0)
}
export const running = (e: Ev) => e.data.segments?.find((s) => s.end === null)?.side ?? null
export const lastSide = (e: Ev): Side | undefined => e.data.last ?? e.data.segments?.at(-1)?.side

export function title(e: Ev) {
  if (e.type === 'diaper' && e.data.state) return `Pañal ${e.data.state}`
  if (e.type === 'bottle') return e.data.milk === 'materna' ? 'Biberón · leche materna' : 'Biberón · fórmula'
  if (e.type === 'med' && e.data.name) return e.data.name
  return KINDS[e.type].label
}

export function detail(e: Ev, now: number): string {
  const d = e.data, at = hhmm(e.started_at)
  switch (e.type) {
    case 'feeding': {
      const l = sideMs(e, 'L', now), r = sideMs(e, 'R', now)
      const parts = [l > 0 && `Izq ${dur(l)}`, r > 0 && `Der ${dur(r)}`].filter(Boolean).join(' + ')
      return `${at} · ${isActive(e) ? 'en curso · ' : ''}${parts || 'menos de 1 min'}`
    }
    case 'sleep': return e.ended_at ? `${at} a ${hhmm(e.ended_at)} · ${dur(ms(e.ended_at) - ms(e.started_at))}` : `${at} · durmiendo`
    case 'bottle': return `${at}${d.ml ? ` · ${num(d.ml)} ml` : ''}`
    case 'med': return `${at}${d.dose ? ` · ${d.dose}` : ''}`
    case 'solids': return `${at}${d.name ? ` · ${d.name}` : ''}`
    case 'temp': return `${at} · ${num(d.value ?? 0, 1)} °C`
    case 'weight': return `${at} · ${num(d.value ?? 0, 3)} kg`
    case 'height': return `${at} · ${num(d.value ?? 0, 1)} cm`
    default: return at
  }
}
