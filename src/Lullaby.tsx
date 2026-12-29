import { Music, Square } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { toast } from './store'

// Melodías propias (tools/canciones.py): sin derechos de autor y disponibles sin conexión.
const SONGS = [['estrellita', 'Estrellita'], ['brahms', 'Cuna de Brahms'], ['martinillo', 'Martinillo'], ['canon', 'Canon'], ['olas', 'Olas'], ['ruido', 'Ruido blanco']] as const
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

export function LullabyButton({ open, onToggle }: { open: boolean; onToggle(): void }) {
  const { song, shown } = useLullaby()
  return shown ? <button className={'round note-btn' + (song ? ' on' : '')} aria-label="Canciones de cuna" aria-expanded={open} onClick={onToggle}><Music /></button> : null
}

export function LullabyBar() {
  const { song, shown } = useLullaby()
  return shown ? <div className="songs">{SONGS.map(([k, label]) => (
    <button key={k} className="chip" aria-pressed={song === k} onClick={() => (song === k ? stop() : void play(k))}>{song === k && <Square fill="currentColor" />}{label}</button>))}</div> : null
}

/** En el inicio, solo mientras suena: para frenarla sin volver a Lactancia */
export function NowPlaying() {
  const { song } = useLullaby()
  return song ? <button className="playing" aria-label={`Frenar ${name(song)}`} onClick={stop}><Square fill="currentColor" />{name(song)}</button> : null
}
