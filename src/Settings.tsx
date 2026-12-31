import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { backend } from './backend'
import { parseExport } from './importCsv'
import { DailySettings } from './Daily'
import { PhotoCrop } from './PhotoCrop'
import { setTheme, useTheme } from './theme'
import { forgetAlerts } from './alerts'
import { useFavs } from './favs'
import { setLullabies, useLullaby } from './Lullaby'
import { ALL, KINDS } from './kinds'
import { importAll, leave, sync, toast, updateFamily, useStore } from './store'
import { go } from './router'
import { fromKey, dayKey } from './time'
import { Choice, Field, Page } from './ui'
import { PickTime } from './Wheel'
import type { Invite, Member } from './types'

const LEAVE = '#salir' // no choca con el nombre de una persona
const pretty = (c: string) => c.replace(/(.{4})(?=.)/g, '$1-')
const ROLE = { admin: 'Familia', carer: 'Quien lo cuida' } as const

/** Cada navegador donde se entra es un ingreso aparte: acá se juntan por nombre. */
function people(members: Member[]) {
  const by = new Map<string, { name: string; ids: string[]; role: Member['role'] }>()
  for (const m of members) {
    const k = m.name.trim().toLocaleLowerCase('es'), p = by.get(k)
    if (!p) by.set(k, { name: m.name.trim(), ids: [m.user_id], role: m.role })
    else { p.ids.push(m.user_id); if (m.role === 'admin') p.role = 'admin' }
  }
  return [...by.values()]
}

export function SettingsPage() {
  const { profile, pending, events } = useStore()
  const favs = useFavs()
  const theme = useTheme()
  const { shown } = useLullaby()
  const [photo, setPhoto] = useState<File>()
  const [file, setFile] = useState<Awaited<ReturnType<typeof parseExport>> | null>(null)
  const [busy, setBusy] = useState(false)
  const { family, me, members } = profile!
  const admin = me.role === 'admin'
  const [name, setName] = useState(family.baby_name)
  const [birth, setBirth] = useState(family.birth_date)
  const [codes, setCodes] = useState<Invite[]>([])
  const [confirm, setConfirm] = useState<string | null>(null)
  const load = () => { if (admin) backend.invites().then(setCodes, () => {}) }
  useEffect(load, [admin])
  const attempt = (f: () => Promise<unknown>, done: string) => f().then(() => toast(done), () => toast('No se pudo. Revisá la conexión.'))

  const run = async (replace: boolean) => {
    setBusy(true)
    await attempt(() => importAll(file!, replace), `${file!.length} registros importados`)
    setBusy(false); setFile(null)
  }

  const share = async (c: Invite) => {
    const text = `Para entrar a la app de ${family.baby_name}: abrí ${location.origin} y poné este código: ${pretty(c.code)}`
    if (navigator.share) await navigator.share({ text }).catch(() => {})
    else { await navigator.clipboard.writeText(text); toast('Copiado') }
  }

  return (
    <Page title="Ajustes">
      {photo && <PhotoCrop file={photo} onCancel={() => setPhoto(undefined)} onDone={(jpeg) => { setPhoto(undefined); void attempt(() => updateFamily({ photo: jpeg }), 'Foto guardada') }} />}
      {admin && <Field label="Bebé">
        <label className="photo">
          <img src={family.photo ?? '/icon.svg'} alt="" /><span>Cambiar foto</span>
          <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setPhoto(f) }} />
        </label>
        <input className="input" aria-label="Nombre" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <PickTime label="Fecha de nacimiento" kind="date" value={birth ? fromKey(birth).getTime() : Date.now()} max={Date.now()} onPick={(t) => setBirth(dayKey(t))}><span>{birth ? fromKey(birth).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Fecha de nacimiento'}</span></PickTime>
        {(name !== family.baby_name || birth !== family.birth_date) && <button className="primary" disabled={!name.trim() || !birth} onClick={() => attempt(() => updateFamily({ baby_name: name.trim(), birth_date: birth }), 'Guardado')}>Guardar</button>}
        <Choice value={family.sex ?? 'M'} options={[['M', 'Nene'], ['F', 'Nena']]} onChange={(sex) => void attempt(() => updateFamily({ sex }), 'Guardado')} />
      </Field>}

      <Field label="Apariencia">
        <Choice value={theme} options={[['auto', 'Automática'], ['light', 'Clara'], ['dark', 'Oscura']]} onChange={setTheme} />
      </Field>

      <Field label="Accesos directos">
        <button className="input link" onClick={() => go('accesos')}>{favs.length ? ALL.filter((k) => favs.includes(k)).map((k) => KINDS[k].label).join(', ') : 'Elegir'}<ChevronRight /></button>
      </Field>

      <Field label="Recordatorios">
        <button className="input link" onClick={() => go('ficha')}>Turnos y vacunas<ChevronRight /></button>
        <button className="input link" onClick={() => go('avisos')}>Avisos<ChevronRight /></button>
      </Field>

      {admin && <DailySettings />}

      <Field label="Botón de música">
        <Choice value={shown ? 'si' : 'no'} options={[['si', 'Mostrar'], ['no', 'Ocultar']]} onChange={(v) => setLullabies(v === 'si')} />
      </Field>

      {admin && <Field label="Invitar">
        {codes.map((c) => (
          <div key={c.role} className="plain"><span>{(c.role === 'carer' && family.carer_name) || ROLE[c.role]}<br /><code>{pretty(c.code)}</code></span><button className="chip" onClick={() => share(c)}>Compartir</button></div>
        ))}
      </Field>}

      <Field label="Personas">
        {people(members).map(({ name, ids, role }) => {
          const mine = ids.includes(me.user_id)
          return <div key={name} className="plain"><span>{name}{mine ? ' (vos)' : ''}<br /><small>{role === 'admin' ? 'Familia' : `Cuida a ${family.baby_name}`}{ids.length > 1 && ` · ${ids.length} dispositivos`}</small></span>
            {admin && !mine && <button className="chip" onClick={() => {
              if (confirm !== name) return setConfirm(name)
              void attempt(async () => { for (const id of ids) await backend.removeMember(id); await sync(); load() }, `${name} ya no tiene acceso`)
            }}>{confirm === name ? '¿Seguro? Quitar' : 'Quitar'}</button>}
          </div>
        })}
      </Field>

      {admin && <Field label="Importar de Mi bebé">
        {file ? <>
          <p>{file.length} registros en el archivo.</p>
          <button className="primary" disabled={busy} onClick={() => run(true)}>{busy ? 'Importando…' : events.length ? `Borrar los ${events.length} actuales e importar` : 'Importar'}</button>
          {events.length > 0 && !busy && <button className="chip center" onClick={() => run(false)}>Importar sin borrar</button>}
        </> : <label className="input file">Elegir archivo CSV
          <input type="file" accept=".csv,text/csv,text/comma-separated-values" onChange={(e) => { const f = e.target.files?.[0]; if (f) f.text().then((t) => parseExport(t, family.id)).then(setFile, () => toast('No pude leer ese archivo')) }} />
        </label>}
      </Field>}

      <button className="chip center" onClick={() => {
        if (confirm !== LEAVE) return setConfirm(LEAVE)
        void leave().then(forgetAlerts).catch(() => toast('No se pudo. Revisá la conexión.'))
      }}>{confirm !== LEAVE ? 'Salir en este teléfono' : pending ? `Hay ${pending} sin enviar que se pierden. ¿Salir igual?` : '¿Seguro? Vas a necesitar el código para volver'}</button>
    </Page>
  )
}
