export const EVENT_NAMES = ['app_open', 'game_started', 'lap_completed', 'game_completed', 'replay_started', 'return_visit'] as const
export type EventName = typeof EVENT_NAMES[number]
export type Outcome = 'victory' | 'defeat' | 'insolvent'
export type GameSignal = { key: string; instance?:string; mode: 'local' | 'cloud'; completedLaps: number[]; outcome?: Outcome; chapterId?: string; totalLaps?: number }
export type AnalyticsEvent = { id: string; anonymousId: string; name: EventName; properties: Record<string, string | number | boolean> }
export const isUUID = (value: unknown): value is string => typeof value === 'string' && /^[\da-f]{8}-[\da-f]{4}-[1-5][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(value)
const common = ['schema_version', 'platform', 'app_build', 'test_mode', 'first_seen', 'occurred_at', 'visit_id']
const isoDate = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value) && Number.isFinite(Date.parse(value))
const specific: Record<EventName, string[]> = {
  app_open: ['opening'], game_started: ['game_id', 'mode', 'start_reason'],
  lap_completed: ['game_id', 'mode', 'lap'],
  game_completed: ['game_id', 'mode', 'outcome', 'completed_laps', 'completed_four_laps'],
  replay_started: ['game_id', 'mode'], return_visit: ['days_since_first_seen'],
}

/** Reconstruct the whitelist at both disk and SDK boundaries. No arbitrary payload survives. */
export function sanitizeEvent(value: unknown): AnalyticsEvent | null {
  if (!value || typeof value !== 'object') return null
  const e = value as Partial<AnalyticsEvent>
  if (!isUUID(e.id) || !isUUID(e.anonymousId) || !EVENT_NAMES.includes(e.name as EventName) || !e.properties) return null
  const name = e.name as EventName, p = e.properties, properties: AnalyticsEvent['properties'] = {}
  for (const key of [...common, ...specific[name]]) {
    const v = p[key]
    if (!['string', 'number', 'boolean'].includes(typeof v)) return null
    properties[key] = v
  }
  if (p.schema_version !== 1 || p.platform !== 'web' || typeof p.test_mode !== 'boolean'
    || typeof p.app_build !== 'string' || !(/^[a-zA-Z0-9._-]{1,64}$/).test(p.app_build)
    || !isUUID(p.visit_id) || !isoDate(p.first_seen) || !isoDate(p.occurred_at)) return null
  if ('game_id' in properties && (!isUUID(p.game_id) || !['local', 'cloud'].includes(String(p.mode)))) return null
  // Legacy Chapter 1 records keep their exact schema. New campaign events carry
  // a paired context so six/eight-round Chapter 2 is never interpreted as four laps.
  let total = 4
  if ('game_id' in properties && ('chapter_id' in p || 'total_laps' in p)) {
    if (typeof p.chapter_id !== 'string' || !/^chapter-[1-5]$/.test(p.chapter_id)
      || typeof p.total_laps !== 'number'
      || (p.chapter_id === 'chapter-2' ? ![6,8].includes(p.total_laps) : p.total_laps !== 4)) return null
    properties.chapter_id = p.chapter_id; properties.total_laps = p.total_laps
    total = p.total_laps
  }
  if (name === 'app_open' && !['cold_start', 'foreground', 'consent_enabled'].includes(String(p.opening))) return null
  if (name === 'game_started' && !['fresh', 'replay'].includes(String(p.start_reason))) return null
  if (name === 'lap_completed' && (!Number.isInteger(p.lap) || Number(p.lap) < 1 || Number(p.lap) > total)) return null
  if (name === 'game_completed' && (!['victory', 'defeat', 'insolvent'].includes(String(p.outcome))
    || !Number.isInteger(p.completed_laps) || Number(p.completed_laps) < 0 || Number(p.completed_laps) > total
    || p.completed_four_laps !== (total === 4 && p.completed_laps === 4))) return null
  if (name === 'return_visit' && (!Number.isInteger(p.days_since_first_seen) || Number(p.days_since_first_seen) < 1)) return null
  return { id: e.id, anonymousId: e.anonymousId, name, properties }
}
