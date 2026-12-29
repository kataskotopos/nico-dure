import { ArrowUpRight, Music, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react'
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
// Tienen derechos de autor: no se copian acá, se abre la versión oficial
const spotify = (path: string) => 'https://open.spotify.com/' + path
const FAMOUS = [
  ['The Happy Song', 'Imogen Heap', spotify('track/6snoOAATGyud5oaIT9gwws')],
  ["Guns N' Roses", 'para bebés', spotify('album/5dEdYpJR27Ggmc0jp0Oflg')],
  ['Queen', 'para bebés', spotify('album/7GWzwOQTOGlyqwUOJSWPCN')],
  ['The Beatles', 'para bebés', spotify('album/72rqMC6REF40AyvXTIxh2z')],
  ['Coldplay', 'para bebés', spotify('album/024hcYNo4l8DXgCfoXR4JA')],
  ['U2', 'para bebés', spotify('album/6GpsAa3pL8emUsgNpCLuTJ')],
  ['Pink Floyd', 'Wish You Were Here', spotify('track/4A52ogy6uXOBs4ucOvVNhz')],
  ['Metallica', 'Nothing Else Matters', spotify('track/2FYslLHxQbVkwLgKE3ACLO')],
  ['The Cure', 'para bebés', spotify('album/4g8z4lndGfNGx4IVyxLjJ7')],
  ['Soda Stereo', 'en YouTube', 'https://www.youtube.com/watch?v=KgrlwR3RWOk'],
] as const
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
export const isPlaying = () => !!audio && !audio.paused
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

function Panel({ onClose }: { onClose(): void }) {
  const { song, on } = useLullaby()
  const [tab, setTab] = useState<Tab>(groupOf(song)[0])
  const list = GROUPS.find(([k]) => k === tab)?.[2]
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
            return <button key={k} className="song" aria-pressed={playing} aria-label={(playing ? 'Pausar ' : 'Reproducir ') + full([k, l, extra])} onClick={() => (playing ? pause() : void play(k))}><span className="play"><PlayIcon on={playing} /></span><span>{l}{extra && <small>{extra}</small>}</span></button>
          })}
          {!list && <p>Se abren en Spotify.</p>}
          {!list && FAMOUS.map(([l, extra, url]) => <a key={url} className="song" href={url} target="_blank" rel="noreferrer" onClick={pause}><span className="play"><ArrowUpRight /></span><span>{l}<small>{extra}</small></span></a>)}
        </div>
        <div className="player">
          <strong>{song ? name(song) : 'Elegí algo para escuchar'}</strong>
          <button aria-label="Anterior" disabled={!song} onClick={() => skip(-1)}><SkipBack fill="currentColor" /></button>
          <button className="play big" aria-label={on ? 'Pausar' : 'Reproducir'} onClick={() => (on ? pause() : void play(song ?? (list ?? GROUPS[0][2])[0][0]))}><PlayIcon on={on} /></button>
          <button aria-label="Siguiente" disabled={!song} onClick={() => skip(1)}><SkipForward fill="currentColor" /></button>
        </div>
      </div>
    </dialog>
  )
}
