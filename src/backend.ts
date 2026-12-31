import { createClient } from '@supabase/supabase-js'
import type { AlertPrefs, Ev, Family, Invite, Profile } from './types'

export interface Handlers { onEvent(e: Ev): void; onChange(): void }

export interface Backend {
  demo: boolean
  /** null = este teléfono no pertenece a ninguna familia */
  profile(): Promise<Profile | null>
  join(code: string, name: string): Promise<void>
  leave(): Promise<void>
  pull(since: string | null): Promise<Ev[]>
  push(e: Ev): Promise<Ev>
  pushMany(rows: Ev[]): Promise<void>
  updateFamily(id: string, patch: Partial<Family>): Promise<void>
  invites(): Promise<Invite[]>
  removeMember(userId: string): Promise<void>
  alertPrefs(): Promise<AlertPrefs | null>
  saveAlertPrefs(p: AlertPrefs): Promise<void>
  pushKey(): Promise<string>
  savePush(s: PushSubscription): Promise<void>
  dropPush(endpoint: string): Promise<void>
  /** Manda una notificación de prueba; false si no salió */
  testPush(): Promise<boolean>
  /** onChange: se (re)conectó o cambió el perfil, conviene volver a sincronizar */
  subscribe(familyId: string, h: Handlers): () => void
}

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

function supabaseBackend(url: string, key: string): Backend {
  const sb = createClient(url, key, { auth: { detectSessionInUrl: false } })
  const ok = <T,>(r: { data: T; error: unknown }): T => { if (r.error) throw r.error; return r.data }
  const EV = 'id,family_id,type,started_at,ended_at,data,note,created_by_name,updated_by_name,updated_at,deleted_at'
  const PAGE = 1000

  return {
    demo: false,
    async profile() {
      const { data: { session }, error } = await sb.auth.getSession()
      if (error) throw error
      if (!session) return null
      const members = ok(await sb.from('members').select('user_id,name,role').order('created_at'))!
      const me = members.find((m) => m.user_id === session.user.id)
      if (!me) return null
      const family = ok(await sb.from('families').select('id,baby_name,birth_date,sex,photo,carer_name,daily').single())
      return { family, members, me } as Profile
    },
    async join(code, name) {
      const { data: { session } } = await sb.auth.getSession()
      if (!session) {
        const r = ok(await sb.functions.invoke('entrar', { body: { code } }))
        if (r.error) throw new Error(r.error)
        ok(await sb.auth.setSession({ access_token: r.access_token, refresh_token: r.refresh_token }))
      }
      ok(await sb.rpc('join_family', { p_code: code, p_name: name }))
    },
    async leave() {
      ok(await sb.rpc('leave_family'))
      await sb.auth.signOut({ scope: 'local' })
    },
    async pull(since) {
      const all: Ev[] = []
      for (let from = 0; ; from += PAGE) {
        let q = sb.from('events').select(EV).order('updated_at').order('id').range(from, from + PAGE - 1)
        if (since) q = q.gte('updated_at', since)
        const rows = ok(await q) as Ev[]
        all.push(...rows)
        if (rows.length < PAGE) return all
      }
    },
    async push(e) {
      const { id, family_id, type, started_at, ended_at, data, note, deleted_at } = e
      return ok(await sb.from('events')
        .upsert({ id, family_id, type, started_at, ended_at, data, note, deleted_at })
        .select(EV).single()) as Ev
    },
    async pushMany(rows) {
      for (let i = 0; i < rows.length; i += 500) {
        ok(await sb.from('events').upsert(rows.slice(i, i + 500).map(({ id, family_id, type, started_at, ended_at, data, note, deleted_at }) =>
          ({ id, family_id, type, started_at, ended_at, data, note, deleted_at }))))
      }
    },
    async updateFamily(id, patch) { ok(await sb.from('families').update(patch).eq('id', id)) },
    async invites() { return ok(await sb.rpc('my_invites')) as Invite[] },
    async removeMember(userId) { ok(await sb.rpc('remove_member', { p_user: userId })) },
    async alertPrefs() { return ok(await sb.from('alert_prefs').select('feed,feed_hours,feed_from,agenda,med').maybeSingle()) as AlertPrefs | null },
    async saveAlertPrefs({ feed, feed_hours, feed_from, agenda, med }) {
      const { data } = await sb.auth.getSession()
      ok(await sb.from('alert_prefs').upsert({ user_id: data.session?.user.id, feed, feed_hours, feed_from, agenda, med }))
    },
    async pushKey() { return ok(await sb.functions.invoke('avisos', { body: { accion: 'clave' } })).clave },
    async savePush(s) {
      const { keys } = s.toJSON()
      ok(await sb.rpc('save_push', { p_endpoint: s.endpoint, p_p256dh: keys!.p256dh, p_auth: keys!.auth, p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone }))
    },
    async dropPush(endpoint) { ok(await sb.from('push_subs').delete().eq('endpoint', endpoint)) },
    async testPush() { return !!ok(await sb.functions.invoke('avisos', { body: { accion: 'prueba' } })).ok },
    subscribe(familyId, h) {
      const filter = `family_id=eq.${familyId}`
      const ch = sb.channel('familia-' + familyId)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter }, (p) => {
          const row = p.new as Partial<Ev>
          if (row.id && row.data) h.onEvent(row as Ev)
          else h.onChange()
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'families', filter: `id=eq.${familyId}` }, h.onChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'members' }, h.onChange)
        .subscribe((s) => { if (s === 'SUBSCRIBED') h.onChange() })
      return () => { void sb.removeChannel(ch) }
    },
  }
}

/** Sin Supabase configurado: todo queda en este navegador. Sirve para probar la app. */
function demoBackend(): Backend {
  const K = 'demo-db'
  type Db = { profile: Profile | null; events: Ev[] }
  const read = (): Db => JSON.parse(localStorage.getItem(K) ?? '{"profile":null,"events":[]}')
  const write = (db: Db) => localStorage.setItem(K, JSON.stringify(db))
  return {
    demo: true,
    async profile() { return read().profile },
    async join(_code, name) {
      const db = read()
      const me = { user_id: 'yo', name, role: 'admin' as const }
      const birth = new Date(Date.now() - 160 * 864e5).toISOString().slice(0, 10)
      db.profile = { me, members: [me], family: db.profile?.family ?? { id: 'demo', baby_name: 'Bebé', birth_date: birth, sex: 'M', photo: null, daily: [{ name: 'Vitamina', on: true }, { name: 'Probiótico', on: true }] } }
      write(db)
    },
    async leave() { localStorage.removeItem(K) },
    async pull(since) { return read().events.filter((e) => !since || e.updated_at >= since) },
    async push(e) {
      const db = read()
      const saved = { ...e, updated_at: new Date().toISOString() }
      db.events = [...db.events.filter((x) => x.id !== e.id), saved]
      write(db)
      return saved
    },
    async pushMany(rows) {
      const db = read(), at = new Date().toISOString()
      const all = new Map(db.events.map((e) => [e.id, e]))
      for (const e of rows) all.set(e.id, { ...e, updated_at: at })
      db.events = [...all.values()]
      write(db)
    },
    async updateFamily(_id, patch) {
      const db = read()
      if (db.profile) Object.assign(db.profile.family, patch)
      write(db)
    },
    async invites() { return [{ role: 'admin', code: 'DEMO00000001' }, { role: 'carer', code: 'DEMO00000002' }] },
    async removeMember() {},
    async alertPrefs() { return JSON.parse(localStorage.getItem('demo-avisos') ?? 'null') },
    async saveAlertPrefs(p) { localStorage.setItem('demo-avisos', JSON.stringify(p)) },
    async pushKey() { return '' }, async savePush() {}, async dropPush() {}, async testPush() { return false },
    subscribe(_f, h) {
      const fn = (e: StorageEvent) => { if (e.key === K) h.onChange() }
      window.addEventListener('storage', fn)
      return () => window.removeEventListener('storage', fn)
    },
  }
}

export const backend = url && key ? supabaseBackend(url, key) : demoBackend()
