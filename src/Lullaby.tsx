import { Music, Square } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { toast } from './store'

// Melodías propias (tools/canciones.py): sin derechos de autor y disponibles sin conexión.
const GROUPS = [
  ['Canciones', [['estrellita', 'Estrellita'], ['brahms', 'Cuna de Brahms'], ['martinillo', 'Martinillo'], ['corderito', 'El corderito'], ['rema', 'Rema tu bote'], ['alegria', 'Himno a la alegría'], ['minue', 'Minué'], ['canon', 'Canon'], ['greensleeves', 'Greensleeves']]],
  ['Sonidos', [['ruido', 'Ruido blanco'], ['shhh', 'Shhh'], ['latidos', 'Latidos'], ['lluvia', 'Lluvia'], ['olas', 'Olas'], ['secador', 'Secador']]],
] as const
const SONGS = [...GROUPS[0][1], ...GROUPS[1][1]]
type Song = (typeof SONGS)[number][0]
const LIMIT = 30 * 60_000 // se apaga sola

let state: { song: Song | null; shown: boolean } = { song: null, shown: localStorage.getItem('canciones') !== 'no' }
const subs = new Set<() => void>()
const set = (s: Partial<typeof state>) => { state = { ...state, ...s }; subs.forEach((f) => f()) }
export const useLullaby = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)

// Un <audio> común sigue sonando con la pantalla bloqueada y al cambiar de pantalla
let audio: HTMLAudioElement | undefined
let since = 0
function player() {
  if (audio) return audio
  const a = audio = new Audio()
  a.loop = true
  a.addEventListener('timeupdate', () => { if (Date.now() - since > LIMIT) stop() })
  a.addEventListener('pause', () => { if (a.paused) set({ song: null }) })
  return a
}

export function stop() { audio?.pause(); set({ song: null }) }

async function play(song: Song) {
  const a = player()
  a.src = `/canciones/${song}.mp3`
  since = Date.now()
  set({ song })
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: name(song), artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] })
  try { await a.play() } catch (e) {
    // Elegir otra canción enseguida cancela la anterior: eso no es un error
    if ((e as Error).name === 'AbortError' || state.song !== song) return
    set({ song: null }); toast('No se pudo reproducir. Revisá la conexión.')
  }
}

const name = (s: Song) => SONGS.find(([k]) => k === s)![1]

export function setLullabies(shown: boolean) {
  localStorage.setItem('canciones', shown ? 'si' : 'no')
  if (!shown) stop()
  set({ shown })
}

/** Botón de música: redondo en Lactancia, flotante a la izquierda en el inicio */
export function LullabyButton({ float }: { float?: boolean }) {
  const { song, shown } = useLullaby()
  const [open, setOpen] = useState(false)
  if (!shown) return null
  return <>
    <button className={(float ? 'fab left' : 'round') + ' note-btn' + (song ? ' on' : '')} aria-label={song ? `Música: suena ${name(song)}` : 'Música'} onClick={() => setOpen(true)}><Music /></button>
    {open && createPortal(<Panel onClose={() => setOpen(false)} />, document.body)}
  </>
}

function Panel({ onClose }: { onClose(): void }) {
  const { song } = useLullaby()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="songs" aria-label="Música" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
      <div>
        {GROUPS.map(([label, items]) => <section key={label} className="field"><h2>{label}</h2><div className="chips">{items.map(([k, l]) => (
          <button key={k} className="chip" aria-pressed={song === k} onClick={() => (song === k ? stop() : void play(k))}>{song === k && <Square fill="currentColor" />}{l}</button>))}</div></section>)}
      </div>
    </dialog>
  )
}
