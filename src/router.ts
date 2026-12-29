import { useSyncExternalStore } from 'react'

// Cada pantalla es una entrada del historial: así el botón "atrás" de Android
// y el gesto de iOS funcionan. El índice dice si hay adónde volver.
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
window.addEventListener('popstate', emit)
const index = () => (history.state?.i as number | undefined) ?? 0

export const useRoute = () =>
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => location.hash).replace(/^#\/?/, '').split('/')
export const go = (path: string) => { history.pushState({ i: index() + 1 }, '', '#/' + path); emit() }
export const replace = (path: string) => { history.replaceState({ i: index() }, '', '#/' + path); emit() }
export const back = () => (index() > 0 ? history.back() : replace(''))

// Al tocar una notificación con la app ya abierta
navigator.serviceWorker?.addEventListener('message', (e) => { if (typeof e.data?.path === 'string' && e.data.path) go(e.data.path) })
