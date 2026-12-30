// Entrada con código de invitación: si el código existe, crea un usuario para ese
// teléfono y devuelve su sesión. Sin código válido no se crea nada.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return reply({ error: 'metodo' }, 405)
  const { code } = await req.json().catch(() => ({}))
  if (typeof code !== 'string' || code.length > 60) return reply({ error: 'codigo_invalido' })

  const url = Deno.env.get('SUPABASE_URL')!, key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const auth = { persistSession: false, autoRefreshToken: false }
  const admin = createClient(url, key, { auth })
  const valid = await admin.rpc('check_code', { p_code: code })
  if (valid.error) { console.error(valid.error); return reply({ error: 'servidor' }, 500) }
  if (!valid.data) return reply({ error: 'codigo_invalido' })

  const email = `${crypto.randomUUID()}@telefono.invalid`
  const password = crypto.randomUUID() + crypto.randomUUID()
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (made.error) { console.error(made.error); return reply({ error: 'servidor' }, 500) }
  const { data, error } = await createClient(url, key, { auth }).auth.signInWithPassword({ email, password })
  if (error || !data.session) {
    console.error(error)
    await admin.auth.admin.deleteUser(made.data.user.id)
    return reply({ error: 'servidor' }, 500)
  }
  return reply({ access_token: data.session.access_token, refresh_token: data.session.refresh_token })
})
