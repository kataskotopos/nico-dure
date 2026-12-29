import { useEffect, useState } from 'react'
import { backend } from './backend'
import { leave, sync, toast, updateFamily, useStore } from './store'
import { dayKey } from './time'
import { Field, Page } from './ui'
import type { Invite } from './types'

const pretty = (c: string) => c.replace(/(.{4})(?=.)/g, '$1-')
const ROLE = { admin: 'Familia', carer: 'Cuidado' } as const

/** Recorta al centro y achica: queda de unos 20 KB */
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file)
  const s = Math.min(img.width, img.height), c = document.createElement('canvas')
  c.width = c.height = 320
  c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 320, 320)
  return c.toDataURL('image/jpeg', 0.8)
}

export function SettingsPage() {
  const { profile, pending } = useStore()
  const { family, me, members } = profile!
  const admin = me.role === 'admin'
  const [name, setName] = useState(family.baby_name)
  const [birth, setBirth] = useState(family.birth_date)
  const [codes, setCodes] = useState<Invite[]>([])
  const [confirm, setConfirm] = useState<string | null>(null)
  const load = () => { if (admin) backend.invites().then(setCodes, () => {}) }
  useEffect(load, [admin])
  const attempt = (f: () => Promise<unknown>, done: string) => f().then(() => toast(done), () => toast('No se pudo. Revisá la conexión.'))

  const share = async (c: Invite) => {
    const text = `Para entrar a la app de ${family.baby_name}: abrí ${location.origin} y poné este código: ${pretty(c.code)}`
    if (navigator.share) await navigator.share({ text }).catch(() => {})
    else { await navigator.clipboard.writeText(text); toast('Copiado') }
  }

  return (
    <Page title="Ajustes">
      {admin && <Field label="Bebé">
        <label className="photo">
          <img src={family.photo ?? '/icon.svg'} alt="" /><span>Cambiar foto</span>
          <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) void attempt(async () => updateFamily({ photo: await shrink(f) }), 'Foto guardada') }} />
        </label>
        <input className="input" aria-label="Nombre" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input" aria-label="Fecha de nacimiento" type="date" max={dayKey(Date.now())} value={birth} onChange={(e) => setBirth(e.target.value)} />
        {(name !== family.baby_name || birth !== family.birth_date) && <button className="primary" disabled={!name.trim() || !birth} onClick={() => attempt(() => updateFamily({ baby_name: name.trim(), birth_date: birth }), 'Guardado')}>Guardar</button>}
      </Field>}

      {admin && <Field label="Invitar">
        <p className="help">“Familia” ve y carga todo, y además edita el perfil e invita. “Cuidado” ve y carga todo.</p>
        {codes.map((c) => (
          <div key={c.role} className="plain"><span>{ROLE[c.role]}<br /><code>{pretty(c.code)}</code></span><button className="chip" onClick={() => share(c)}>Compartir</button></div>
        ))}
      </Field>}

      <Field label="Quiénes entran">
        {members.map((m) => (
          <div key={m.user_id} className="plain"><span>{m.name}{m.user_id === me.user_id ? ' (vos)' : ''}<br /><small>{ROLE[m.role]}</small></span>
            {admin && m.user_id !== me.user_id && <button className="chip" onClick={() => {
              if (confirm !== m.user_id) return setConfirm(m.user_id)
              void attempt(async () => { await backend.removeMember(m.user_id); await sync(); load() }, `${m.name} ya no tiene acceso`)
            }}>{confirm === m.user_id ? '¿Seguro? Quitar' : 'Quitar'}</button>}
          </div>
        ))}
        {admin && <p className="help">Al quitar a alguien, cambia el código de su grupo. Lo que cargó se conserva.</p>}
      </Field>

      <button className="chip center" onClick={() => {
        if (confirm !== 'leave') return setConfirm('leave')
        void leave().catch(() => toast('No se pudo. Revisá la conexión.'))
      }}>{confirm !== 'leave' ? 'Salir en este teléfono' : pending ? `Hay ${pending} sin enviar que se pierden. ¿Salir igual?` : '¿Seguro? Vas a necesitar el código para volver'}</button>
    </Page>
  )
}
