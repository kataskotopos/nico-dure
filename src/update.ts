import { isPlaying } from './Lullaby'

// En iPhone la app del inicio queda congelada en memoria y al volver no se recarga sola:
// se compara con lo publicado y, si cambió, se recarga. Solo en el inicio y sin música,
// para no cortar una carga a medias.
const current = document.querySelector<HTMLScriptElement>('script[type=module][src*="/assets/"]')?.getAttribute('src')
let latest: string | undefined, asked = 0

function apply() {
  if (!latest || latest === current || document.visibilityState !== 'visible') return
  if (!/^#?\/?$/.test(location.hash) || isPlaying()) return
  if (sessionStorage.getItem('version') === latest) return // ya se intentó: no entrar en un bucle
  sessionStorage.setItem('version', latest)
  location.reload()
}
async function check() {
  if (document.visibilityState !== 'visible') return
  if (Date.now() - asked > 60_000) {
    asked = Date.now()
    try {
      const r = await fetch('/', { cache: 'no-store' })
      if (r.ok) latest = /src="(\/assets\/[^"]+\.js)"/.exec(await r.text())?.[1]
    } catch { asked = 0 } // sin conexión: se mira la próxima vez
  }
  apply()
}
if (import.meta.env.PROD && current) {
  document.addEventListener('visibilitychange', () => void check())
  window.addEventListener('pageshow', () => void check())
  window.addEventListener('hashchange', apply)
  setInterval(() => void check(), 15 * 60_000)
}
