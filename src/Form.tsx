import { Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { wakeUp } from './actions'
import { DIAPER, DIAPER_ICON, KINDS, isActive, num, sideMs, sideName } from './kinds'
import { back, go } from './router'
import { remove, save, toast, useStore } from './store'
import { HOUR, MIN, ago, dayName, dur, hhmm, ms, useNow } from './time'
import { Chips, Choice, Field, Note, Page, Stepper, When } from './ui'
import type { Ev, EvData, Kind, Side } from './types'

const LIMITS: Partial<Record<Kind, [number, number]>> = { temp: [30, 45], weight: [0.5, 60], height: [30, 150], head: [25, 65] }

/** Valores usados antes, sin repetir, del más reciente al más viejo */
const recent = <T,>(events: Ev[], type: Kind, get: (e: Ev) => T | undefined, n: number) =>
  [...new Set(events.filter((e) => e.type === type).map(get).filter((x): x is T => x !== undefined && x !== ''))].slice(0, n)

export function Form({ kind, ev }: { kind: Kind; ev?: Ev }) {
  const { events } = useStore()
  const now = useNow(30_000)
  const prev = useMemo(() => events.find((e) => e.type === kind && e.id !== ev?.id), []) // al abrir
  const [start, setStart] = useState<number | null>(ev ? ms(ev.started_at) : null)
  const [end, setEnd] = useState<number | null>(ev?.ended_at ? ms(ev.ended_at) : null)
  const [note, setNote] = useState(ev?.note ?? '')
  const [asleep, setAsleep] = useState(kind === 'sleep' && (!ev || !ev.ended_at))
  const [d, setD] = useState<EvData>(() => {
    if (ev?.type === 'feeding') return { ...ev.data, l: Math.round(sideMs(ev, 'L', Date.now()) / 1000), r: Math.round(sideMs(ev, 'R', Date.now()) / 1000) }
    if (ev) return ev.data
    if (kind === 'bottle') return { milk: prev?.data.milk ?? 'formula', ml: prev?.data.ml }
    if (kind === 'diaper') return {}
    // Si hay un remedio en curso con próxima dosis, se arranca con ese
    if (kind === 'med' && prev?.data.every && now - ms(prev.started_at) < 36 * HOUR) return { name: prev.data.name, dose: prev.data.dose, every: prev.data.every }
    if (kind === 'weight' || kind === 'height' || kind === 'head') return { value: prev?.data.value }
    return {}
  })
  const patch = (p: EvData) => setD((x) => ({ ...x, ...p }))

  const lim = LIMITS[kind]
  const problem =
    kind === 'feeding' && !(d.l || d.r || d.both) ? 'Poné los minutos de al menos un lado'
    : kind === 'bottle' && !d.ml ? 'Falta la cantidad'
    : kind === 'bottle' && d.ml! > 500 ? 'Revisá la cantidad'
    : kind === 'diaper' && !d.state ? 'Elegí cómo estaba'
    : kind === 'med' && !d.name?.trim() ? 'Falta el nombre'
    : kind === 'note' && !note.trim() ? 'Escribí la nota'
    : lim && d.value === undefined ? 'Falta el valor'
    : lim && (d.value! < lim[0] || d.value! > lim[1]) ? `Tiene que estar entre ${num(lim[0])} y ${num(lim[1])}`
    : kind === 'sleep' && !asleep && (end ?? now) <= (start ?? now) ? 'El final tiene que ser después del inicio'
    : (start ?? 0) > now + 10 * MIN || (end ?? 0) > now + 10 * MIN ? 'Esa hora todavía no pasó'
    : null

  function submit(over: EvData = {}) {
    const data: EvData = { ...d, ...over }
    let s = start ?? Date.now()
    let e = s
    if (kind === 'feeding') {
      const len = ((data.l ?? 0) + (data.r ?? 0) + (data.both ?? 0)) * 1000
      if (start === null) s = Date.now() - len // "Ahora" = recién terminó
      e = s + len
      delete data.segments
      if (!data.both && !(data.l && data.r)) data.last = data.l ? 'L' : 'R'
    }
    if (kind === 'sleep') e = end ?? Date.now()
    if (data.name) data.name = data.name.trim()
    if (data.dose !== undefined) data.dose = data.dose.trim() || undefined
    save({
      id: ev?.id, type: kind, started_at: new Date(s).toISOString(),
      ended_at: kind === 'sleep' && asleep ? null : new Date(e).toISOString(), data, note,
    })
    toast(ev ? 'Cambios guardados' : `${KINDS[kind].label}: guardado`)
    back()
  }

  const meds = recent(events, 'med', (e) => e.data.name, 8)
  const lastMed = kind === 'med' && d.name?.trim()
    ? events.find((e) => e.type === 'med' && e.id !== ev?.id && e.data.name?.toLowerCase() === d.name!.trim().toLowerCase()) : undefined
  const sleeping = kind === 'sleep' && !ev ? events.find((e) => e.type === 'sleep' && isActive(e)) : undefined

  if (sleeping) return (
    <Page kind="sleep" title="Sueño" footer={<button className="primary" onClick={() => { wakeUp(sleeping, (id) => go('editar/' + id)); back() }}>Se despertó</button>}>
      <div className="total"><strong>{dur(now - ms(sleeping.started_at))}</strong></div>
      <button className="chip center" onClick={() => go('editar/' + sleeping.id)}>Corregir la hora</button>
    </Page>
  )

  return (
    <Page kind={kind} title={KINDS[kind].label} footer={
      <>{ev && <button className="ghost" aria-label="Borrar" onClick={() => { remove(ev); back() }}><Trash2 /></button>}
        <button className="primary" disabled={!!problem} onClick={() => submit()}>{problem ?? 'Guardar'}</button></>}>

      {kind === 'bottle' && <>
        <Choice value={d.milk} options={[['formula', 'Fórmula'], ['materna', 'Leche materna']]} onChange={(milk) => patch({ milk })} />
        <Field label="Cantidad">
          <Stepper value={d.ml} step={10} unit="ml" label="mililitros" onChange={(ml) => patch({ ml })} />
          <Chips items={(() => { const r = recent(events, 'bottle', (e) => e.data.ml, 4); return (r.length > 2 ? r : [60, 90, 120, 150]).sort((a, b) => a - b).map((x) => x + ' ml') })()}
            value={d.ml + ' ml'} onPick={(v) => patch({ ml: parseInt(v) })} />
        </Field></>}

      {kind === 'diaper' && <Field label="¿Cómo estaba?">
        <Choice grid value={d.state} options={(['mojado', 'sucio', 'mixto'] as const).map((k) => [k, DIAPER[k], DIAPER_ICON[k]])} onChange={(state) => patch({ state })} />
      </Field>}

      {kind === 'feeding' && <>
        {(['L', 'R'] as Side[]).map((s) => {
          const k = s === 'L' ? 'l' : 'r'
          return <Field key={s} label={sideName[s]}><Stepper label={'minutos ' + sideName[s]} step={1} unit="min" value={d[k] ? Math.max(1, Math.round(d[k]! / 60)) : 0} onChange={(m) => patch({ [k]: (m ?? 0) * 60 })} /></Field>
        })}
        {ev?.data.both !== undefined && <Field label="Ambos"><Stepper label="minutos Ambos" step={1} unit="min" value={d.both ? Math.max(1, Math.round(d.both / 60)) : 0} onChange={(m) => patch({ both: (m ?? 0) * 60 })} /></Field>}
      </>}

      {kind === 'med' && <>
        <Field label="¿Qué se le dio?">
          <Chips items={meds} value={d.name} onPick={(name) => patch({ name, dose: events.find((e) => e.type === 'med' && e.data.name === name)?.data.dose })} />
          <input className="input" aria-label="Medicamento" placeholder="Nombre del medicamento" maxLength={80} value={d.name ?? ''} onChange={(e) => patch({ name: e.target.value })} />
        </Field>
        {lastMed && <p className="warn">Última: {dayName(new Date(lastMed.started_at)).toLowerCase()} {hhmm(lastMed.started_at)}, {ago(ms(lastMed.started_at), now)}{lastMed.created_by_name && `, ${lastMed.created_by_name}`}{!!lastMed.data.every && (start ?? now) < ms(lastMed.started_at) + lastMed.data.every * HOUR && <><br /><strong>La próxima es a las {hhmm(ms(lastMed.started_at) + lastMed.data.every * HOUR)}</strong></>}</p>}
        <Field label="Dosis"><input className="input" aria-label="Dosis" placeholder="Por ejemplo: 2,5 ml" maxLength={60} value={d.dose ?? ''} onChange={(e) => patch({ dose: e.target.value })} /></Field>
        <Field label="Avisar la próxima dosis">
          <Chips items={['No', ...[4, 6, 8, 12, 24].map((h) => `En ${h} h`)]} value={d.every ? `En ${d.every} h` : 'No'} onPick={(v) => patch({ every: parseInt(v.slice(3)) || undefined })} />
        </Field>
      </>}

      {kind === 'solids' && <Field label="¿Qué comió?">
        <Chips items={recent(events, 'solids', (e) => e.data.name, 8)} value={d.name} onPick={(name) => patch({ name })} />
        <input className="input" aria-label="Comida" placeholder="Por ejemplo: puré de zapallo" maxLength={120} value={d.name ?? ''} onChange={(e) => patch({ name: e.target.value })} />
      </Field>}

      {kind === 'temp' && <Field label="Temperatura"><Stepper label="grados" unit="°C" step={0.1} dec={1} value={d.value} placeholder="36,5" onChange={(value) => patch({ value: d.value === undefined && value !== undefined && value <= 0.1 ? 36.5 : value })} /></Field>}
      {kind === 'weight' && <Field label="Peso"><Stepper label="kilos" unit="kg" step={0.05} dec={3} value={d.value} placeholder="0,00" onChange={(value) => patch({ value })} /></Field>}
      {kind === 'height' && <Field label="Largo"><Stepper label="centímetros" unit="cm" step={0.5} dec={1} value={d.value} placeholder="0" onChange={(value) => patch({ value })} /></Field>}

      {kind === 'head' && <Field label="Circunferencia de cabeza"><Stepper label="centímetros" unit="cm" step={0.5} dec={1} value={d.value} placeholder="0" onChange={(value) => patch({ value })} /></Field>}
      {kind === 'pump' && <Field label="Cantidad"><Stepper label="mililitros" unit="ml" step={10} value={d.ml} onChange={(ml) => patch({ ml })} /></Field>}

      {kind === 'sleep' && !ev && <Choice value={asleep ? 'now' : 'past'} options={[['now', 'Se durmió'], ['past', 'Ya se despertó']]}
        onChange={(v) => { setAsleep(v === 'now'); if (v === 'past' && start === null) setStart(Date.now() - HOUR) }} />}

      {kind === 'note' && <Note open value={note} onChange={setNote} />}

      <Field label={kind === 'feeding' ? (start === null ? 'Terminó' : 'Empezó') : kind === 'sleep' ? 'Se durmió' : 'Hora'}>
        <When key={String(asleep)} value={start} onChange={setStart} />
      </Field>
      {kind === 'sleep' && !asleep && <Field label="Se despertó"><When value={end} onChange={setEnd} /></Field>}

      {kind !== 'note' && <Note value={note} onChange={setNote} />}
    </Page>
  )
}
