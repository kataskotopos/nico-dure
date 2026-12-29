import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'

const V = 280 // lado del visor, en px
const OUT = 480
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))

/** Acomodar la foto dentro del círculo: arrastrar, pellizcar o usar la barra. */
export function PhotoCrop({ file, onDone, onCancel }: { file: File; onDone(jpeg: string): void; onCancel(): void }) {
  const [img, setImg] = useState<HTMLImageElement>()
  const [failed, setFailed] = useState(false)
  const [p, setP] = useState({ zoom: 1, x: 0, y: 0 }) // x, y: centro de la foto respecto del centro del visor
  const fingers = useRef(new Map<number, { x: number; y: number }>())

  useEffect(() => {
    const url = URL.createObjectURL(file), i = new Image()
    i.onload = () => setImg(i)
    i.onerror = () => setFailed(true)
    i.src = url
    return () => { i.onload = i.onerror = null; URL.revokeObjectURL(url) }
  }, [file])

  // zoom 1 = la foto cubre justo el visor. El mínimo la muestra entera.
  const cover = img ? V / Math.min(img.naturalWidth, img.naturalHeight) : 1
  const min = img ? Math.min(img.naturalWidth, img.naturalHeight) / Math.max(img.naturalWidth, img.naturalHeight) : 1
  const max = 5
  const size = (zoom: number) => ({ w: (img?.naturalWidth ?? 0) * cover * zoom, h: (img?.naturalHeight ?? 0) * cover * zoom })
  const fit = (zoom: number, x: number, y: number) => {
    const z = clamp(zoom, min, max), { w, h } = size(z), mx = Math.abs(w - V) / 2, my = Math.abs(h - V) / 2
    return { zoom: z, x: clamp(x, -mx, mx), y: clamp(y, -my, my) }
  }
  // Agranda alrededor de un punto del visor
  const zoomAt = (q: typeof p, zoom: number, cx = 0, cy = 0) => {
    const z = clamp(zoom, min, max), k = z / q.zoom
    return fit(z, cx + (q.x - cx) * k, cy + (q.y - cy) * k)
  }

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const f = fingers.current, was = f.get(e.pointerId)
    if (!was) return
    const is = { x: e.clientX, y: e.clientY }, other = [...f].find(([id]) => id !== e.pointerId)?.[1]
    f.set(e.pointerId, is)
    if (!other) { setP((q) => fit(q.zoom, q.x + is.x - was.x, q.y + is.y - was.y)); return }
    const r = e.currentTarget.getBoundingClientRect()
    const gap = (a: typeof is) => Math.hypot(a.x - other.x, a.y - other.y) || 1
    const cx = (is.x + other.x) / 2 - r.left - r.width / 2, cy = (is.y + other.y) / 2 - r.top - r.height / 2
    setP((q) => { const z = zoomAt(q, q.zoom * gap(is) / gap(was), cx, cy); return fit(z.zoom, z.x + (is.x - was.x) / 2, z.y + (is.y - was.y) / 2) })
  }
  const up = (e: PointerEvent) => { fingers.current.delete(e.pointerId) }

  const done = () => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, k = OUT / V, { w, h } = size(p.zoom)
    c.width = c.height = OUT
    g.fillStyle = '#6eabf0'
    g.fillRect(0, 0, OUT, OUT)
    g.imageSmoothingQuality = 'high'
    g.drawImage(img!, ((V - w) / 2 + p.x) * k, ((V - h) / 2 + p.y) * k, w * k, h * k)
    let q = 0.88, out = c.toDataURL('image/jpeg', q)
    while (out.length > 190_000 && q > 0.3) out = c.toDataURL('image/jpeg', q -= 0.12)
    onDone(out)
  }

  const { w, h } = size(p.zoom)
  return (
    <div className="crop" role="dialog" aria-modal="true" aria-label="Acomodar foto">
      {failed ? <p>No pude abrir esa imagen.</p> : <>
        <div className="crop-view" style={{ width: V, height: V }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }) }}>
          {img && <img src={img.src} alt="" draggable={false} style={{ width: w, height: h, transform: `translate(${(V - w) / 2 + p.x}px, ${(V - h) / 2 + p.y}px)` }} />}
        </div>
        <input type="range" aria-label="Tamaño" min={Math.log(min)} max={Math.log(max)} step="any" value={Math.log(p.zoom)} onChange={(e) => { const z = Math.exp(Number(e.target.value)); setP((q) => zoomAt(q, z)) }} />
      </>}
      <div className="crop-foot">
        <button className="ghost" onClick={onCancel}>Cancelar</button>
        {!failed && <button className="primary" disabled={!img} onClick={done}>Guardar</button>}
      </div>
    </div>
  )
}
