export type Kind =
  | 'feeding' | 'bottle' | 'diaper' | 'med' | 'sleep' | 'solids'
  | 'temp' | 'bath' | 'weight' | 'height' | 'head' | 'pump' | 'note'
  | 'turno' | 'vacuna' // agenda: van en la misma tabla pero no son registros del día

export type Side = 'L' | 'R'
export interface Segment { side: Side; start: number; end: number | null }

/** Los campos que usa cada tipo. Todo opcional: vive en una columna jsonb. */
export interface EvData {
  segments?: Segment[] // lactancia con el cronómetro en marcha
  both?: number // segundos entre los dos pechos, cuando no se sabe cuánto fue de cada uno
  l?: number // segundos de pecho izquierdo
  r?: number
  last?: Side // con cuál terminó
  milk?: 'formula' | 'materna'
  ml?: number
  state?: 'mojado' | 'sucio' | 'mixto' | 'limpio'
  name?: string
  dose?: string
  imported?: boolean // vino del historial de la otra app: no se sabe quién lo cargó
  value?: number // temperatura, peso, largo
  place?: string
  remind?: number[] // minutos antes
  done?: boolean // vacuna aplicada
  ask?: 'pregunta' | 'contar' // nota para la pediatra; sigue siendo 'note' para que una versión vieja la muestre sin romperse
  doneAt?: number // cuándo se hizo la pregunta
  every?: number // remedio: horas hasta la próxima dosis
  daily?: boolean // se marcó desde las tarjetas de todos los días
  plan?: string // fecha que tenía prevista, por si se destilda
}

export interface Ev {
  id: string
  family_id: string
  type: Kind
  started_at: string
  ended_at: string | null
  data: EvData
  note: string | null
  created_by_name: string
  updated_by_name: string
  updated_at: string
  deleted_at: string | null
}

export interface DailyItem { name: string; on: boolean }
export interface Family { id: string; baby_name: string; birth_date: string; sex: 'M' | 'F'; carer_name?: string | null; photo: string | null; daily?: DailyItem[] }
export interface Member { user_id: string; name: string; role: 'admin' | 'carer' }
export interface Profile { family: Family; members: Member[]; me: Member }
export interface AlertPrefs { feed: boolean | null; feed_hours: number; feed_from: 'teta' | 'toma'; agenda: boolean | null; med: boolean | null }
export interface Invite { role: 'admin' | 'carer'; code: string }
