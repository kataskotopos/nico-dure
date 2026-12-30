import { Music, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { toast } from './store'
import { Choice } from './ui'

// Melodías propias (tools/canciones.py): sin derechos de autor y disponibles sin conexión.
const GROUPS = [
  ['cuna', 'Cuna', [['estrellita', 'Estrellita'], ['brahms', 'Cuna de Brahms'], ['martinillo', 'Martinillo'], ['luna', 'A la luz de la luna'], ['corderito', 'El corderito'], ['puente', 'Puente de Londres'], ['rema', 'Rema tu bote'], ['noche', 'Noche de paz']]],
  ['clasicas', 'Clásicas', [['canon', 'Canon'], ['minue', 'Minué'], ['elisa', 'Para Elisa'], ['alegria', 'Himno a la alegría'], ['alegria-bach', 'Jesús, alegría'], ['largo', 'Nuevo Mundo'], ['manana', 'La mañana'], ['greensleeves', 'Greensleeves']]],
  ['combinados', 'Combinados', [['mix-panza', 'En la panza', 'latidos y ruido suave'], ['mix-brahms', 'Brahms', 'latidos y ruido blanco'], ['mix-estrellita', 'Estrellita', 'latidos y ruido blanco'], ['mix-elisa', 'Para Elisa', 'latidos y ruido blanco'], ['mix-luna', 'La luna', 'latidos y ruido marrón'], ['mix-largo', 'Nuevo Mundo', 'latidos y ruido marrón'], ['mix-canon', 'Canon', 'latidos y lluvia'], ['mix-noche', 'Noche de paz', 'latidos y olas']]],
  ['naturaleza', 'Naturaleza', [['lluvia', 'Lluvia'], ['olas', 'Olas'], ['arroyo', 'Arroyo'], ['viento', 'Viento'], ['pajaros', 'Pájaros'], ['grillos', 'Grillos'], ['fogata', 'Fogata']]],
  ['ruidos', 'Ruidos', [['ruido', 'Ruido blanco'], ['marron', 'Ruido marrón'], ['shhh', 'Shhh'], ['latidos', 'Latidos'], ['secador', 'Secador'], ['ventilador', 'Ventilador'], ['aspiradora', 'Aspiradora'], ['auto', 'Auto']]],
] as const
type Song = (typeof GROUPS)[number][2][number][0]
type Tab = (typeof GROUPS)[number][0] | 'famosas'
// Tienen derechos de autor: no se copian, suenan acá con el reproductor de YouTube.
// Varios videos de la misma canción: si uno no se puede usar, se prueba el siguiente.
const FAMOUS = [
  ['The Happy Song', 'Imogen Heap', '64fxnnZLGZM', 'E4rG99LJ4Bo'],
  ["Guns N' Roses", "Sweet Child O' Mine", 'KJAay6Pc47M'],
  ['Queen', 'Bohemian Rhapsody', 'rx46tEekNKc', 'dWiStgpDUqY'],
  ['The Beatles', 'Hey Jude', 'XePoyCFaqQU'],
  ['Coldplay', 'Clocks', '0e6HbFJa_ZM', '4na3G57E5co'],
  ['U2', 'With or Without You', 'UV8pqmQ8mns', '0bD1nM3KlcQ'],
  ['Pink Floyd', 'Wish You Were Here', 'Dy976AlhWJw', 'DKmOW-glHo0'],
  ['Metallica', 'Nothing Else Matters', 'eI6nTJLImIc', 'q9RXnJUx6JA'],
  ['The Cure', 'Just Like Heaven', 'h7hW2psH9mM', 'VV7QrPpOR9I'],
  ['Soda Stereo', 'para bebés', 'KgrlwR3RWOk'],
] as const
type Famous = (typeof FAMOUS)[number]
const YT = 'https://www.youtube.com'
const groupOf = (s: Song | null) => GROUPS.find(([, , list]) => list.some(([k]) => k === s)) ?? GROUPS[0]
const full = ([, l, extra]: readonly [string, string, string?]) => (extra ? `${l}, ${extra}` : l)
const name = (s: Song) => full(groupOf(s)[2].find(([k]) => k === s)!)
const LIMIT = 30 * 60_000 // se apaga sola

// `song` es la elegida: en pausa sigue a mano para retomarla
let state: { song: Song | null; on: boolean; shown: boolean } = { song: null, on: false, shown: localStorage.getItem('canciones') !== 'no' }
const subs = new Set<() => void>()
const set = (s: Partial<typeof state>) => { state = { ...state, ...s }; subs.forEach((f) => f()) }
export const useLullaby = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => state)

// Un <audio> común sigue sonando con la pantalla bloqueada y al cambiar de pantalla
let watching = false // hay un video abierto
export const isPlaying = () => watching || (!!audio && !audio.paused)
let audio: HTMLAudioElement | undefined
let since = 0
function player() {
  if (audio) return audio
  const a = audio = new Audio()
  a.loop = true
  a.addEventListener('timeupdate', () => { if (Date.now() - since > LIMIT) a.pause() })
  a.addEventListener('pause', () => { if (a.paused) set({ on: false }) })
  a.addEventListener('play', () => { since = Date.now(); set({ on: true }) })
  return a
}

const pause = () => audio?.pause()

async function play(song: Song) {
  const a = player()
  // Retomar la misma sigue desde donde estaba
  if (song !== state.song || a.error) a.src = `/canciones/${song}.mp3`
  since = Date.now()
  set({ song, on: true })
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('previoustrack', () => skip(-1))
    navigator.mediaSession.setActionHandler('nexttrack', () => skip(1))
    navigator.mediaSession.metadata = new MediaMetadata({ title: name(song), artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] })
  }
  try { await a.play() } catch (e) {
    // Elegir otra canción enseguida cancela la anterior: eso no es un error
    if ((e as Error).name === 'AbortError' || state.song !== song) return
    set({ song: null, on: false }); toast('No se pudo reproducir. Revisá la conexión.')
  }
}

/** Anterior o siguiente dentro del mismo grupo */
function skip(by: number) {
  const list = groupOf(state.song)[2], i = list.findIndex(([k]) => k === state.song)
  void play(list[(i + by + list.length) % list.length][0])
}

export function setLullabies(shown: boolean) {
  localStorage.setItem('canciones', shown ? 'si' : 'no')
  if (!shown) { pause(); set({ song: null }) }
  set({ shown })
}

/** Botón de música: redondo en Lactancia, flotante a la izquierda en el inicio */
export function LullabyButton({ float }: { float?: boolean }) {
  const { song, on, shown } = useLullaby()
  const [open, setOpen] = useState(false)
  if (!shown) return null
  return <>
    <button className={(float ? 'fab left' : 'round note-btn') + (on ? ' on' : '')} aria-label={song && on ? `Música: suena ${name(song)}` : 'Música'} onClick={() => setOpen(true)}><Music /></button>
    {open && createPortal(<Panel onClose={() => setOpen(false)} />, document.body)}
  </>
}

const PlayIcon = ({ on }: { on: boolean }) => (on ? <Pause fill="currentColor" strokeWidth={0} /> : <Play fill="currentColor" />)

function Video({ item, onClose }: { item: Famous; onClose(): void }) {
  const [, artist, ...ids] = item
  const [n, setN] = useState(0)
  const frame = useRef<HTMLIFrameElement>(null)
  const id = ids[n] as string | undefined
  useEffect(() => {
    watching = true
    const off = setTimeout(onClose, LIMIT)
    return () => { watching = false; clearTimeout(off) }
  }, [])
  useEffect(() => {
    // El reproductor avisa sus errores a quien se presenta primero
    const hello = setInterval(() => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), YT), 400)
    const heard = (e: MessageEvent) => {
      if (e.origin !== YT || e.source !== frame.current?.contentWindow) return
      clearInterval(hello)
      try { if (JSON.parse(e.data).event === 'onError') setN((x) => x + 1) } catch { /* otro mensaje */ }
    }
    window.addEventListener('message', heard)
    return () => { clearInterval(hello); window.removeEventListener('message', heard) }
  }, [n])
  return (
    <div className="video">
      <div><strong>{item[0]}<small>Suena mientras esto esté abierto</small></strong><button className="round" aria-label="Cerrar video" onClick={onClose}><X /></button></div>
      {id ? <iframe key={id} ref={frame} title={`${item[0]}, ${artist}`} allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin"
        src={`${YT}/embed/${id}?autoplay=1&playsinline=1&rel=0&loop=1&playlist=${id}&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`} />
        : <p>YouTube no deja pasarla acá. <a href={`${YT}/watch?v=${ids[0]}`} target="_blank" rel="noreferrer">Abrir en YouTube</a></p>}
    </div>
  )
}

function Panel({ onClose }: { onClose(): void }) {
  const { song, on } = useLullaby()
  const [tab, setTab] = useState<Tab>(groupOf(song)[0])
  const list = GROUPS.find(([k]) => k === tab)?.[2]
  const [video, setVideo] = useState<Famous | null>(null)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="songs" aria-label="Música" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
      <div>
        <div className="songs-head"><h2>Música y sonidos</h2><button className="round" aria-label="Cerrar" onClick={() => ref.current?.close()}><X /></button></div>
        <Choice<Tab> value={tab} options={[...GROUPS.map(([k, l]) => [k, l] as [Tab, string]), ['famosas', 'Famosas']]} onChange={setTab} />
        <div className="song-list">
          {list?.map((x) => {
            const [k, l, extra] = x as readonly [Song, string, string?], playing = on && song === k
            return <button key={k} className="song" aria-pressed={playing} aria-label={(playing ? 'Pausar ' : 'Reproducir ') + full([k, l, extra])} onClick={() => { setVideo(null); if (playing) pause(); else void play(k) }}><span className="play"><PlayIcon on={playing} /></span><span>{l}{extra && <small>{extra}</small>}</span></button>
          })}
          {!list && FAMOUS.map((f) => <button key={f[2]} className="song" aria-pressed={f === video} aria-label={`Reproducir ${f[0]}, ${f[1]}`} onClick={() => { pause(); setVideo(f) }}><span className="play"><PlayIcon on={false} /></span><span>{f[0]}<small>{f[1]}</small></span></button>)}
        </div>
        {video ? <Video key={video[2]} item={video} onClose={() => setVideo(null)} /> : <div className="player">
          <strong>{song ? name(song) : 'Elegí algo para escuchar'}</strong>
          <button aria-label="Anterior" disabled={!song} onClick={() => skip(-1)}><SkipBack fill="currentColor" /></button>
          <button className="play big" aria-label={on ? 'Pausar' : 'Reproducir'} onClick={() => (on ? pause() : void play(song ?? (list ?? GROUPS[0][2])[0][0]))}><PlayIcon on={on} /></button>
          <button aria-label="Siguiente" disabled={!song} onClick={() => skip(1)}><SkipForward fill="currentColor" /></button>
        </div>}
      </div>
    </dialog>
  )
}
