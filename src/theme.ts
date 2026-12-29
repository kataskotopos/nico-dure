import { useSyncExternalStore } from 'react'

export type Theme = 'auto' | 'light' | 'dark'
// La clave y los colores se repiten en index.html, que lo aplica antes de pintar.
const media = matchMedia('(prefers-color-scheme: dark)')
const subs = new Set<() => void>()
const read = (): Theme => { const t = localStorage.getItem('theme'); return t === 'light' || t === 'dark' ? t : 'auto' }

function apply() {
  const t = read(), dark = t === 'dark' || (t === 'auto' && media.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#232e3c' : '#ffffff')
}
media.addEventListener('change', apply)
apply()

export const useTheme = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, read)
export function setTheme(t: Theme) {
  if (t === 'auto') localStorage.removeItem('theme'); else localStorage.setItem('theme', t)
  apply()
  subs.forEach((f) => f())
}
