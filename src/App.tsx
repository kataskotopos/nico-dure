import { useEffect, useState } from 'react'
import { backend } from './backend'
import { AgendaForm, HealthPage, AlertsPage } from './Agenda'
import { loadAlerts } from './alerts'
import { SummaryPage } from './Summary'
import { FeedingEdit, FeedingPage } from './Feeding'
import { Form } from './Form'
import { AddPage, ShortcutsPage, Home } from './Home'
import { KINDS, isActive } from './kinds'
import { replace, useRoute } from './router'
import { SettingsPage } from './Settings'
import { Diary } from './Diary'
import { DayPage, Stats } from './Stats'
import { closeToast, join, start, useStore } from './store'
import type { Kind } from './types'

function Join() {
  const [code, setCode] = useState(backend.demo ? 'PRUEBA' : '')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try { await join(code, name.trim()); replace('') } catch (x) {
      setErr(String((x as Error)?.message).includes('codigo_invalido') ? 'Ese código no existe. Fijate que esté completo.' : 'No se pudo entrar. Revisá la conexión y probá de nuevo.')
    } finally { setBusy(false) }
  }
  return (
    <form className="join" onSubmit={submit}>
      <img src="/icon.svg" alt="" />
      <h1>Bebé al día</h1>
      {backend.demo && <p>Modo de prueba: cualquier código sirve y los datos quedan solo en este teléfono.</p>}
      <label>Tu nombre<input className="input" required maxLength={40} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Código de invitación<input className="input code" required autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} /></label>
      {err && <p className="warn" role="alert">{err}</p>}
      <button className="primary" disabled={busy || !name.trim() || !code.trim()}>{busy ? 'Entrando…' : 'Entrar'}</button>
    </form>
  )
}

function Screen() {
  const [a, b, c] = useRoute()
  const { events, agenda } = useStore()
  if (a === 'pecho' || (a === 'nuevo' && b === 'feeding')) return <FeedingPage />
  if (a === 'ficha' || a === 'agenda') return <HealthPage view={b} month={c} /> // 'agenda' es adonde llevan las notificaciones
  if (a === 'pediatra') return <SummaryPage tab={b} />
  if (a === 'avisos') return <AlertsPage />
  if (a === 'nuevo' && (b === 'turno' || b === 'vacuna')) return <AgendaForm key={'n' + b} kind={b} />
  if (a === 'editar') { const ev = agenda.find((e) => e.id === b); if (ev) return <AgendaForm key={b} kind={ev.type as 'turno' | 'vacuna'} ev={ev} /> }
  if (a === 'nuevo' && b in KINDS) return <Form key={'n' + b} kind={b as Kind} />
  if (a === 'editar') { const ev = events.find((e) => e.id === b); if (ev?.type === 'feeding') return isActive(ev) ? <FeedingPage /> : <FeedingEdit key={b} ev={ev} />; if (ev) return <Form key={b} kind={ev.type} ev={ev} /> }
  if (a === 'diario') return <Diary filter={b} />
  if (a === 'dia') return <DayPage day={b} />
  if (a === 'agregar') return <AddPage />
  if (a === 'accesos') return <ShortcutsPage />
  if (a === 'stats') return <Stats tab={b} sub={c} />
  if (a === 'ajustes') return <SettingsPage />
  return <Home />
}

export function App() {
  const { ready, profile, toast } = useStore()
  const route = useRoute().join('/')
  useEffect(() => { void start() }, [])
  const me = profile?.me.user_id
  useEffect(() => { if (me) void loadAlerts() }, [me])
  const screen = route.split('/')[0]
  useEffect(() => { window.scrollTo(0, 0) }, [screen])
  return (
    <>
      {!ready ? <div className="join"><img src="/icon.svg" alt="Cargando" /></div> : profile ? <Screen /> : <Join />}
      {toast && <div className="toast" role="status" key={toast.key}><span>{toast.text}</span>{toast.action && <button onClick={() => { const r = toast.action!.run; closeToast(); r() }}>{toast.action.label}</button>}</div>}
    </>
  )
}
