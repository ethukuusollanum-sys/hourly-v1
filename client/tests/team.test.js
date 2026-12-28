import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeJoinCode,
  isValidJoinCode,
  formatJoinCode,
  isMissingTeamSchemaError,
  classifyTeamMode,
  pickPrimaryTeam,
  detectTeamMode,
  clearTeamModeCache,
  getTeammateIds,
} from '../src/lib/team.js'

test('normalizeJoinCode uppercases and strips separators', () => {
  assert.equal(normalizeJoinCode(' abcd-2345 '), 'ABCD2345')
  assert.equal(normalizeJoinCode('abcd 2345'), 'ABCD2345')
  assert.equal(normalizeJoinCode(''), '')
  assert.equal(normalizeJoinCode(null), '')
  assert.equal(normalizeJoinCode(undefined), '')
})

test('isValidJoinCode accepts generated alphabet, rejects lookalikes', () => {
  assert.equal(isValidJoinCode('ABCD2345'), true)
  assert.equal(isValidJoinCode('abcd-2345'), true)
  assert.equal(isValidJoinCode('ABCDEFGH'), true)
  // I, O, 0, 1 are excluded from the alphabet to avoid confusion
  assert.equal(isValidJoinCode('ABCD234I'), false)
  assert.equal(isValidJoinCode('ABCD234O'), false)
  assert.equal(isValidJoinCode('ABCD2340'), false)
  assert.equal(isValidJoinCode('ABCD2341'), false)
  // new 10-char codes valid; legacy 8-char codes remain valid
  assert.equal(isValidJoinCode('ABCD234567'), true)
  assert.equal(isValidJoinCode('abcd2-34567'), true)
  // wrong length
  assert.equal(isValidJoinCode('ABCD234'), false)
  assert.equal(isValidJoinCode('ABCD23456'), false)
  assert.equal(isValidJoinCode('ABCD2345678'), false)
  assert.equal(isValidJoinCode(''), false)
})

test('formatJoinCode renders XXXX-XXXX and passes through invalid input', () => {
  assert.equal(formatJoinCode('ABCD2345'), 'ABCD-2345')
  assert.equal(formatJoinCode('abcd2345'), 'ABCD-2345')
  assert.equal(formatJoinCode('ABCD-2345'), 'ABCD-2345')
  assert.equal(formatJoinCode('ABCD234567'), 'ABCD2-34567')
  assert.equal(formatJoinCode(null), '')
  assert.equal(formatJoinCode('ABC'), 'ABC')
})

test('isMissingTeamSchemaError recognises missing table/RPC errors', () => {
  assert.equal(isMissingTeamSchemaError({ code: '42P01' }), true)
  assert.equal(isMissingTeamSchemaError({ code: 'PGRST205' }), true)
  assert.equal(isMissingTeamSchemaError({ code: 'PGRST202' }), true)
  assert.equal(isMissingTeamSchemaError({
    message: "Could not find the table 'public.team_members' in the schema cache",
  }), true)
  assert.equal(isMissingTeamSchemaError({
    message: 'relation "public.teams" does not exist',
  }), true)
  assert.equal(isMissingTeamSchemaError({
    message: 'Could not find the function public.join_team_by_code in the schema cache',
  }), true)
})

test('isMissingTeamSchemaError does not swallow real errors', () => {
  assert.equal(isMissingTeamSchemaError(null), false)
  assert.equal(isMissingTeamSchemaError({ code: '42501', message: 'permission denied for table team_members' }), false)
  assert.equal(isMissingTeamSchemaError({ message: 'Invalid join code' }), false)
  assert.equal(isMissingTeamSchemaError({ message: 'network timeout' }), false)
  assert.equal(isMissingTeamSchemaError({ code: '23505', message: 'duplicate key value violates unique constraint' }), false)
})

test('classifyTeamMode maps probe results', () => {
  assert.equal(classifyTeamMode(null), 'membership')
  assert.equal(classifyTeamMode({ code: 'PGRST205' }), 'legacy')
  assert.equal(classifyTeamMode({ message: 'fetch failed' }), 'unknown')
})

test('pickPrimaryTeam picks earliest membership, stable on ties', () => {
  assert.equal(pickPrimaryTeam([]), null)
  assert.equal(pickPrimaryTeam(null), null)
  const teams = [
    { id: 'b', name: 'Later', joined_at: '2026-02-01T00:00:00Z' },
    { id: 'a', name: 'Earlier', joined_at: '2026-01-01T00:00:00Z' },
  ]
  assert.equal(pickPrimaryTeam(teams).id, 'a')
  const tied = [
    { id: 'z', joined_at: '2026-01-01T00:00:00Z' },
    { id: 'y', joined_at: '2026-01-01T00:00:00Z' },
  ]
  assert.equal(pickPrimaryTeam(tied).id, 'y')
  // falls back to created_at when joined_at absent
  assert.equal(pickPrimaryTeam([
    { id: 'new', created_at: '2026-03-01T00:00:00Z' },
    { id: 'old', created_at: '2026-01-01T00:00:00Z' },
  ]).id, 'old')
})

// Minimal fake supabase query builder: chainable, thenable.
function fakeSupabase(handlers) {
  return {
    from(table) {
      const state = { table, filters: [] }
      const builder = {
        select: () => builder,
        eq: (col, val) => { state.filters.push(['eq', col, val]); return builder },
        in: (col, vals) => { state.filters.push(['in', col, vals]); return builder },
        order: () => builder,
        limit: () => builder,
        then: (resolve, reject) =>
          Promise.resolve(handlers[table](state)).then(resolve, reject),
      }
      return builder
    },
  }
}

test('detectTeamMode: missing table => legacy, present => membership', async () => {
  clearTeamModeCache()
  const legacyDb = fakeSupabase({
    team_members: () => ({ data: null, error: { code: 'PGRST205', message: 'schema cache' } }),
  })
  assert.equal(await detectTeamMode(legacyDb, 'user-1'), 'legacy')

  clearTeamModeCache()
  const memberDb = fakeSupabase({
    team_members: () => ({ data: [], error: null }),
  })
  assert.equal(await detectTeamMode(memberDb, 'user-1'), 'membership')
})

test('detectTeamMode: transient error fails closed to legacy without caching', async () => {
  clearTeamModeCache()
  let calls = 0
  const flakyDb = fakeSupabase({
    team_members: () => (++calls === 1
      ? { data: null, error: { message: 'fetch failed' } }
      : { data: [], error: null }),
  })
  assert.equal(await detectTeamMode(flakyDb, 'user-2'), 'legacy')
  // not cached: next call re-probes and finds membership mode
  assert.equal(await detectTeamMode(flakyDb, 'user-2'), 'membership')
  assert.equal(calls, 2)
})

test('getTeammateIds legacy mode matches settings.team string', async () => {
  clearTeamModeCache()
  const db = fakeSupabase({
    team_members: () => ({ data: null, error: { code: '42P01' } }),
    profiles: state => {
      assert.deepEqual(state.filters, [['eq', 'settings->>team', 'Design']])
      return { data: [{ id: 'me' }, { id: 'mate' }], error: null }
    },
  })
  assert.deepEqual(await getTeammateIds(db, 'me', 'Design'), ['me', 'mate'])
})

test('getTeammateIds membership mode uses co-members, ignores string', async () => {
  clearTeamModeCache()
  let memberQueries = 0
  const db = fakeSupabase({
    team_members: state => {
      memberQueries++
      if (state.filters[0]?.[1] === 'user_id') {
        return { data: [{ team_id: 't1' }], error: null }
      }
      assert.deepEqual(state.filters, [['in', 'team_id', ['t1']]])
      return { data: [{ user_id: 'me' }, { user_id: 'mate' }, { user_id: 'mate' }], error: null }
    },
    profiles: () => { throw new Error('profiles must not be queried in membership mode') },
  })
  assert.deepEqual(await getTeammateIds(db, 'me', 'Design'), ['me', 'mate'])
  assert.ok(memberQueries >= 2)
})

test('getTeammateIds membership mode with no team => solo', async () => {
  clearTeamModeCache()
  const db = fakeSupabase({
    team_members: () => ({ data: [], error: null }),
  })
  assert.deepEqual(await getTeammateIds(db, 'me', 'Design'), ['me'])
})
