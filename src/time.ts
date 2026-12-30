import { useEffect, useState } from 'react'

export const MIN = 60_000, HOUR = 3_600_000
export const ms = (iso: string) => Date.parse(iso)
export const dayStart = (t: number | Date) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d }
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
export const dayKey = (t: number | Date) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
const pad = (n: number) => String(n).padStart(2, '0')

export const hhmm = (t: number | string) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}` }
export const clock = (msec: number) => {
  const s = Math.max(0, Math.floor(msec / 1000)), h = Math.floor(s / 3600)
  return pad(h) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60)
}
export const dur = (msec: number) => {
  const m = Math.round(msec / MIN), h = Math.floor(m / 60)
  return h ? (m % 60 ? `${h} h ${m % 60} min` : `${h} h`) : `${m} min`
}
export const ago = (t: number, now: number) => {
  const d = now - t
  if (d < -MIN) return 'más tarde'
  if (d < MIN) return 'recién'
  if (d >= 48 * HOUR) return `hace ${Math.floor(d / (24 * HOUR))} días`
  return 'hace ' + dur(Math.floor(d / MIN) * MIN)
}
export const dayName = (d: Date, now = Date.now()) => {
  const diff = Math.round((dayStart(now).getTime() - dayStart(d).getTime()) / (24 * HOUR))
  if (diff === 0) return 'Hoy'
  if (diff === 1) return 'Ayer'
  if (diff === -1) return 'Mañana'
  const s = d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
  return s[0].toUpperCase() + s.slice(1)
}
export const age = (birth: string, now: number) => {
  const b = fromKey(birth), n = dayStart(now)
  let months = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth()
  // Aniversario mensual, recortado al último día si el mes es más corto
  const anniv = (m: number) => {
    const last = new Date(b.getFullYear(), b.getMonth() + m + 1, 0).getDate()
    return new Date(b.getFullYear(), b.getMonth() + m, Math.min(b.getDate(), last))
  }
  if (anniv(months) > n) months--
  const days = Math.round((n.getTime() - anniv(months).getTime()) / (24 * HOUR))
  const pl = (x: number, one: string, many: string) => `${x} ${x === 1 ? one : many}`
  const y = Math.floor(months / 12)
  if (y >= 2) return pl(y, 'año', 'años') + (months % 12 ? ` y ${pl(months % 12, 'mes', 'meses')}` : '')
  return [months && pl(months, 'mes', 'meses'), (days || !months) && pl(days, 'día', 'días')].filter(Boolean).join(' y ')
}
/** valor para <input type="datetime-local"> en hora local */
export const toInput = (t: number) => `${dayKey(t)}T${hhmm(t)}`

export function useNow(every: number) {
  const [now, set] = useState(Date.now())
  useEffect(() => {
    const tick = () => set(Date.now())
    const i = setInterval(tick, every)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', tick) }
  }, [every])
  return now
}
