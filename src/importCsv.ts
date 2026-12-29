import type { Draft } from './store'
import type { EvData, Kind, Side } from './types'

// Lee la exportación CSV de "Mi bebé" (en español).
const TYPES: Record<string, Kind> = {
  Lactancia: 'feeding', Biberón: 'bottle', Pañal: 'diaper', Medicación: 'med', Sueño: 'sleep', Sólidos: 'solids', Temperatura: 'temp',
  Baño: 'bath', Peso: 'weight', Largo: 'height', 'Circunferencia de cabeza': 'head', Bombeo: 'pump',
}

function rows(text: string): string[][] {
  const out: string[][] = [[]]
  let cell = '', quoted = false
  const s = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += c; i++ } else quoted = false }
    else if (c === '"') quoted = true
    else if (c === ',') { out.at(-1)!.push(cell); cell = '' }
    else if (c === '\n') { out.at(-1)!.push(cell); cell = ''; out.push([]) }
    else cell += c
  }
  out.at(-1)!.push(cell)
  return out.filter((r) => r.length > 1)
}

/** Mismo registro, mismo id: importar dos veces no duplica. */
async function stableId(key: string) {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].slice(0, 16)
  h[6] = (h[6] & 15) | 0x80; h[8] = (h[8] & 63) | 0x80
  const x = h.map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`
}

export async function parseExport(text: string, familyId: string): Promise<(Draft & { id: string })[]> {
  const [head, ...body] = rows(text)
  const col = (n: string) => head.indexOf(n)
  const [iAt, iEv, iType, iVal, iNum, iFrom, iTo, iNote] = ['Fecha y hora', 'Evento', 'Tipo', 'Valor', 'Valor.Número', 'Inicio', 'Fin', 'Comentarios'].map(col)
  if (iAt < 0 || iEv < 0) throw new Error('formato')
  const seen = new Map<string, number>()
  return Promise.all(body.map((r) => {
    const get = (i: number) => (r[i] ?? '').trim()
    const type: Kind = TYPES[get(iEv)] ?? 'note'
    const sub = get(iType), value = get(iNum) ? Number(get(iNum).replace(',', '.')) : undefined
    const at = Date.parse((get(iFrom) || get(iAt)).replace(' ', 'T'))
    if (isNaN(at)) throw new Error('fecha')
    const end = Date.parse(get(iTo).replace(' ', 'T'))
    const data: EvData = { imported: true }
    let note = get(iNote)
    if (type === 'feeding') {
      // "(I) 4 min 43 s, (D) 5 min 24 s" → "283, 324". Con un solo lado viene un solo número.
      const [first, second] = sub.split(';').map((x) => x.trim())
      const secs = get(iNum).split(',').map((x) => Number(x) || 0)
      if (secs.length > 1) { data.l = secs[0]; data.r = secs[1] }
      else if ((second ?? first) === 'Derecho') data.r = secs[0]
      else data.l = secs[0]
      const last: Side | undefined = first === 'Izquierdo' ? 'L' : first === 'Derecho' ? 'R' : undefined
      if (last) data.last = last
    } else if (type === 'bottle' || type === 'pump') {
      if (type === 'bottle') data.milk = sub === 'Leche materna' ? 'materna' : 'formula'
      // Más de 500 ml: se cargó con la app en onzas (50 "oz" = 1478,7 ml)
      if (value) data.ml = value > 500 ? Math.round(value / 29.5735) : value
    } else if (type === 'diaper') {
      const s = sub.toLowerCase()
      data.state = s === 'sucio' || s === 'mixto' || s === 'limpio' ? s : 'mojado'
    } else if (type === 'med') data.name = sub || 'Medicación'
    else if (type === 'solids') data.name = [sub, get(iVal)].filter(Boolean).join(' ') || undefined
    else if (type === 'temp' || type === 'weight' || type === 'height' || type === 'head') data.value = value
    else if (type === 'note') note = [get(iEv), sub, get(iVal), note].filter(Boolean).join(' · ')
    const key = [familyId, get(iEv), get(iAt)].join('|'), n = seen.get(key) ?? 0
    seen.set(key, n + 1)
    return stableId(n ? `${key}|${n}` : key).then((id) => ({
      id, type, data, note: note || null, started_at: new Date(at).toISOString(), ended_at: new Date(isNaN(end) ? at : Math.max(at, end)).toISOString(),
    }))
  }))
}
