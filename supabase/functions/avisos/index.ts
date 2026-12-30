// Notificaciones push. Tres usos:
//  {accion:'clave'}   devuelve la clave pública que el teléfono necesita para suscribirse
//  {accion:'prueba'}  manda un aviso de prueba a los teléfonos de quien llama
//  x-cron             lo llama la base cuando hay avisos pendientes
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// Solo servicios de push reales: la dirección la manda el teléfono
const HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/

interface Sub { endpoint: string; p256dh: string; auth: string }
interface Alert extends Sub { tz: string; user_id: string; key: string; kind: string; baby: string; title: string; place: string; at: string; hours: number | null }
interface Keys { public_key: string; private_key: string; cron_secret: string }

function text(a: Alert, count: number, now = Date.now()) {
  if (a.kind === 'teta' || a.kind === 'toma') {
    const min = Math.round(Number(a.hours) * 60), h = Math.floor(min / 60), m = min % 60
    return { title: '¿Hora de comer?', body: `Pasaron ${[h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ')} desde la última ${a.kind} de ${a.baby}.`, path: 'pecho', tag: 'toma' }
  }
  if (a.kind === 'med') return { title: `${a.title}: próxima dosis`, body: `Pasaron ${Number(a.hours)} h desde la última.`, path: 'nuevo/med', tag: a.key }
  let timeZone = a.tz
  try { new Intl.DateTimeFormat('es', { timeZone }) } catch { timeZone = 'America/Argentina/Buenos_Aires' }
  const day = (t: number) => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone }).format(t))
  const at = Date.parse(a.at), days = Math.round((day(at) - day(now)) / 864e5)
  const date = new Intl.DateTimeFormat('es-AR', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(at)
  const when = days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : date[0].toUpperCase() + date.slice(1)
  const time = a.kind === 'turno' ? ' a las ' + new Intl.DateTimeFormat('es-AR', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at) : ''
  return { title: `${a.kind === 'turno' ? 'Turno' : count > 1 ? 'Vacunas' : 'Vacuna'}: ${a.title}`, body: `${when}${time}${a.place ? ` · ${a.place}` : ''}`, path: 'agenda', tag: a.key }
}

async function send(s: Sub, msg: { tag: string }, keys: Keys, ttl: number): Promise<'ok' | 'gone' | 'retry'> {
  try {
    if (!HOSTS.test(new URL(s.endpoint).hostname)) return 'gone'
    const r = webpush.generateRequestDetails({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), {
      TTL: ttl, urgency: 'high',
      vapidDetails: { subject: Deno.env.get('SUPABASE_URL')!, publicKey: keys.public_key, privateKey: keys.private_key },
    })
    const { 'Content-Length': _, ...headers } = r.headers as Record<string, string>
    const res = await fetch(r.endpoint, { method: 'POST', headers, body: r.body, signal: AbortSignal.timeout(10_000) })
    if (res.ok) return 'ok'
    console.error('push', res.status, (await res.text()).slice(0, 200))
    return res.status === 404 || res.status === 410 ? 'gone' : 'retry'
  } catch (e) { console.error('push', e); return 'retry' }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return reply({ error: 'metodo' }, 405)
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const getKeys = async (a = {}) => {
    const { data, error } = await admin.rpc('push_keys', a)
    if (error) throw error
    return (data as Keys[])[0]
  }
  try {
    let keys = await getKeys()
    if (!keys) {
      const k = webpush.generateVAPIDKeys()
      keys = await getKeys({ p_public: k.publicKey, p_private: k.privateKey })
    }

    if (req.headers.get('x-cron') === keys.cron_secret) {
      const { data, error } = await admin.rpc('claim_alerts')
      if (error) throw error
      // Las vacunas del mismo día y teléfono salen en un solo aviso
      const groups = Object.values(Object.groupBy(data as Alert[], (a) => a.endpoint + (a.kind === 'vacuna' ? 'vacuna' + a.at : a.key))) as Alert[][]
      const gone: string[] = [], retry: { user_id: string; key: string }[] = [], sent = new Set<string>()
      await Promise.all(groups.map(async (g) => {
        const a = g[0], names = [...new Set(g.map((x) => x.title))]
        const r = await send(a, text({ ...a, title: names.join(' · ') }, names.length), keys, a.hours === null ? 6 * 3600 : 1800)
        if (r === 'ok') g.forEach((x) => sent.add(x.user_id + x.key))
        if (r === 'gone') gone.push(a.endpoint)
        if (r === 'retry') retry.push(...g.map((x) => ({ user_id: x.user_id, key: x.key })))
      }))
      // Si a la misma persona le llegó en otro teléfono, no se repite
      const again = retry.filter((x) => !sent.has(x.user_id + x.key))
      if (gone.length || again.length) await admin.rpc('alerts_result', { p_gone: gone, p_retry: again })
      return reply({ total: data.length, gone: gone.length, retry: again.length })
    }

    const { accion } = await req.json().catch(() => ({}))
    if (accion === 'clave') return reply({ clave: keys.public_key })
    if (accion === 'prueba') {
      const token = req.headers.get('authorization')?.replace(/^Bearer /i, '') ?? ''
      const { data: { user } } = await admin.auth.getUser(token)
      if (!user) return reply({ error: 'sin_sesion' }, 401)
      const { data, error } = await admin.from('push_subs').select('endpoint,p256dh,auth').eq('user_id', user.id)
      if (error) throw error
      const r = await Promise.all((data as Sub[]).map((s) => send(s, { title: 'Avisos activados', body: 'Así te van a llegar.', path: '', tag: 'prueba' } as { tag: string }, keys, 300)))
      return reply({ ok: r.includes('ok') })
    }
    return reply({ error: 'accion' }, 400)
  } catch (e) { console.error(e); return reply({ error: 'servidor' }, 500) }
})
