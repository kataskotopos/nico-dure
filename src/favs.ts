import { useSyncExternalStore } from 'react'
import { ALL } from './kinds'
import type { Kind } from './types'

// Favoritos de este teléfono: cada persona elige los suyos.
const read = (): Kind[] => {
  try { return (JSON.parse(localStorage.getItem('favs') ?? 'null') as Kind[]).filter((k) => ALL.includes(k)) } catch { return ['feeding', 'bottle', 'diaper', 'med'] }
}
let favs = read()
const subs = new Set<() => void>()
export const useFavs = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => favs)
export function toggleFav(k: Kind) {
  favs = favs.includes(k) ? favs.filter((x) => x !== k) : [...favs, k]
  localStorage.setItem('favs', JSON.stringify(favs))
  subs.forEach((f) => f())
}
