// Team membership (dual-mode).
//
// Rollout order: this client ships FIRST, then the owner runs
// supabase/schema.sql. Before the SQL runs, the `teams` / `team_members`
// tables don't exist, detection falls back to "legacy" mode, and the app
// behaves exactly as before (teammates = same settings.team string).
// After the SQL runs, detection finds the tables, switches to
// "membership" mode, and access comes only from team_members rows —
// the settings.team string then grants nothing (RLS enforces this).
//
// All functions take the supabase client as a parameter so the pure
// helpers below can be unit-tested in Node without importing config.

export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no I/O/0/1
export const JOIN_CODE_LENGTH = 8

/** Normalise user input: uppercase, strip spaces/hyphens/other separators. */
export function normalizeJoinCode(input) {
  return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function isValidJoinCode(input) {
  const code = normalizeJoinCode(input)
  if (code.length !== JOIN_CODE_LENGTH) return false
  return [...code].every(ch => JOIN_CODE_ALPHABET.includes(ch))
}

/** Display form XXXX-XXXX (input may be raw or already formatted). */
export function formatJoinCode(input) {
  const code = normalizeJoinCode(input)
  if (code.length !== JOIN_CODE_LENGTH) return code
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

/**
 * True when an error means the membership schema isn't installed yet
 * (table/RPC missing), i.e. we should stay in legacy mode. PostgREST
 * reports missing tables as PGRST205 (schema cache) and missing RPCs as
 * PGRST202; raw Postgres undefined_table is 42P01.
 */
export function isMissingTeamSchemaError(error) {
  if (!error) return false
  if (['42P01', 'PGRST205', 'PGRST202'].includes(error.code)) return true
  const msg = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`
  const mentionsTeam = /team_members|teams|join_team_by_code|create_team|leave_team|regenerate_join_code/i.test(msg)
  const missing = /does not exist|not found|schema cache|could not find|undefined/i.test(msg)
  return mentionsTeam && missing
}

/** Classify a team_members probe result. 'unknown' = transient, don't cache. */
export function classifyTeamMode(error) {
  if (!error) return 'membership'
  if (isMissingTeamSchemaError(error)) return 'legacy'
  return 'unknown'
}

/** Primary team = earliest membership (stable tie-break by team id). */
export function pickPrimaryTeam(teams) {
  if (!Array.isArray(teams) || teams.length === 0) return null
  return [...teams].sort((a, b) => {
    const da = a.joined_at || a.created_at || ''
    const db = b.joined_at || b.created_at || ''
    if (da !== db) return da < db ? -1 : 1
    return String(a.id) < String(b.id) ? -1 : 1
  })[0]
}

// Mode cache: legacy is re-checked after a short TTL so an already-open
// tab picks up membership mode soon after the owner runs the SQL;
// membership is cached until an explicit create/join/leave clears it.
const LEGACY_TTL_MS = 30_000
let modeCache = null // { userId, mode, at }

export function clearTeamModeCache() {
  modeCache = null
}

export async function detectTeamMode(supabase, userId, { force = false } = {}) {
  if (!userId) return 'legacy'
  const now = Date.now()
  if (!force && modeCache && modeCache.userId === userId) {
    if (modeCache.mode === 'membership') return 'membership'
    if (modeCache.mode === 'legacy' && now - modeCache.at < LEGACY_TTL_MS) return 'legacy'
  }
  const { error } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', userId)
    .limit(1)
  const mode = classifyTeamMode(error)
  if (mode !== 'unknown') modeCache = { userId, mode, at: now }
  // Transient failure: behave as legacy for this call (after the SQL,
  // legacy string matching grants nothing, so this fails closed to solo)
  // but don't cache it.
  return mode === 'unknown' ? 'legacy' : mode
}

/** My teams with my role, earliest membership first. [] in legacy mode. */
export async function fetchMyTeams(supabase, userId) {
  const { data: memberships, error } = await supabase
    .from('team_members')
    .select('team_id, role, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  if (error) throw error
  if (!memberships?.length) return []
  const { data: teams, error: teamError } = await supabase
    .from('teams')
    .select('id, name, join_code, created_by, created_at')
    .in('id', memberships.map(m => m.team_id))
  if (teamError) throw teamError
  const byId = new Map((teams || []).map(t => [t.id, t]))
  return memberships
    .filter(m => byId.has(m.team_id))
    .map(m => ({ ...byId.get(m.team_id), role: m.role, joined_at: m.created_at }))
}

/**
 * Ids whose activities/profiles I may see (including myself).
 * Membership mode: co-members of all my teams. Legacy: same
 * settings.team string, exactly as before the migration.
 */
export async function getTeammateIds(supabase, userId, legacyTeamName) {
  const mode = await detectTeamMode(supabase, userId)
  if (mode === 'membership') {
    const { data: mine, error } = await supabase
      .from('team_members')
      .select('team_id')
      .eq('user_id', userId)
    if (error) throw error
    if (!mine?.length) return [userId]
    const { data: members, error: membersError } = await supabase
      .from('team_members')
      .select('user_id')
      .in('team_id', mine.map(m => m.team_id))
    if (membersError) throw membersError
    return [...new Set([userId, ...(members || []).map(m => m.user_id)])]
  }
  if (!legacyTeamName) return [userId]
  const { data: teammates } = await supabase
    .from('profiles')
    .select('id')
    .eq('settings->>team', legacyTeamName)
  return [...new Set([userId, ...(teammates?.map(t => t.id) || [])])]
}

function firstRow(data) {
  return Array.isArray(data) ? (data[0] || null) : (data || null)
}

export async function createTeam(supabase, name) {
  const { data, error } = await supabase.rpc('create_team', { team_name: name })
  if (error) throw error
  clearTeamModeCache()
  return firstRow(data)
}

export async function joinTeamByCode(supabase, code) {
  const { data, error } = await supabase.rpc('join_team_by_code', {
    code: normalizeJoinCode(code),
  })
  if (error) throw error
  clearTeamModeCache()
  return firstRow(data)
}

export async function leaveTeam(supabase, teamId) {
  const { error } = await supabase.rpc('leave_team', { tid: teamId })
  if (error) throw error
  clearTeamModeCache()
}

export async function regenerateJoinCode(supabase, teamId) {
  const { data, error } = await supabase.rpc('regenerate_join_code', { tid: teamId })
  if (error) throw error
  clearTeamModeCache()
  return data
}

/**
 * Onboarding helper: in membership mode, give a brand-new user a private
 * team so Team View works immediately. No-op in legacy mode or when the
 * user already has a team. Never throws — onboarding must not block.
 */
export async function ensurePrivateTeam(supabase, userId, name) {
  try {
    const mode = await detectTeamMode(supabase, userId, { force: true })
    if (mode !== 'membership') return null
    const mine = await fetchMyTeams(supabase, userId)
    if (mine.length > 0) return pickPrimaryTeam(mine)
    return await createTeam(supabase, name || 'My Team')
  } catch (err) {
    console.error('ensurePrivateTeam failed (non-blocking)', err)
    return null
  }
}
