import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  settingsPatch, applySettingsPatch, validateActivityFields, friendlyDbError, LIMITS,
} from '../src/lib/helpers.js'
import { isMissingRpcError, joinTeamByCode } from '../src/lib/team.js'

test('settingsPatch only includes changed keys (stale-tab clobber guard)', () => {
  const base = { workStart: '09:00', theme: { ac: '#111' }, dayOverrides: { '2026-12-25': { type: 'holiday' } } }
  const next = { ...base, workStart: '08:30' }
  assert.deepEqual(settingsPatch(base, next), { workStart: '08:30' })
  assert.deepEqual(settingsPatch(base, base), {})
  assert.deepEqual(settingsPatch(null, { a: 1 }), { a: 1 })
  assert.deepEqual(settingsPatch(base, null), {})
})

test('applySettingsPatch preserves newer keys not in the patch', () => {
  const latest = { workStart: '09:00', dayOverrides: { '2026-12-26': { type: 'leave' } } }
  const merged = applySettingsPatch(latest, { workStart: '08:30' })
  assert.equal(merged.workStart, '08:30')
  assert.deepEqual(merged.dayOverrides, { '2026-12-26': { type: 'leave' } })
  assert.deepEqual(applySettingsPatch(null, { a: 1 }), { a: 1 })
})

test('validateActivityFields enforces DB-mirrored limits', () => {
  assert.equal(validateActivityFields({ name: 'Task', notes: '', category: 'Work' }), null)
  assert.match(validateActivityFields({ name: '  ', notes: '', category: 'Work' }), /required/)
  assert.match(validateActivityFields({ name: 'x'.repeat(LIMITS.activityName + 1), notes: '', category: 'Work' }), /too long/)
  assert.match(validateActivityFields({ name: 'Task', notes: 'x'.repeat(LIMITS.activityNotes + 1), category: 'Work' }), /Notes/)
  assert.match(validateActivityFields({ name: 'Task', notes: '', category: 'x'.repeat(LIMITS.category + 1) }), /Category/)
})

test('friendlyDbError never leaks raw constraint/schema detail', () => {
  assert.match(friendlyDbError({ code: '23505', message: 'duplicate key value violates unique constraint "idx_activities_unique_break"' }), /already exists/)
  assert.doesNotMatch(friendlyDbError({ code: '23514', message: 'violates check constraint "activities_name_len"' }), /activities_name_len/)
  assert.match(friendlyDbError({ code: '42501', message: 'permission denied for table profiles' }), /permission/)
  assert.match(friendlyDbError(new Error('Failed to fetch')), /Network/)
  assert.equal(friendlyDbError(new Error('Invalid join code')), 'Invalid join code. Check it and try again.')
  assert.doesNotMatch(friendlyDbError({ message: 'relation "public.profiles" does not exist' }), /profiles/)
})

test('isMissingRpcError only for not-installed RPCs', () => {
  assert.equal(isMissingRpcError({ code: 'PGRST202' }, 'get_my_profile'), true)
  assert.equal(isMissingRpcError({ message: 'Could not find the function public.get_my_profile in the schema cache' }, 'get_my_profile'), true)
  assert.equal(isMissingRpcError({ message: 'permission denied for function get_my_profile' }, 'get_my_profile'), false)
  assert.equal(isMissingRpcError(null, 'get_my_profile'), false)
})

test('joinTeamByCode: zero rows = invalid code (rate-limit friendly RPC)', async () => {
  const fake = { rpc: async () => ({ data: [], error: null }) }
  await assert.rejects(() => joinTeamByCode(fake, 'ABCD234567'), /Invalid join code/)
  const ok = { rpc: async () => ({ data: [{ id: 't1', name: 'Team', join_code: null, role: 'member' }], error: null }) }
  const row = await joinTeamByCode(ok, 'abcd2-34567')
  assert.equal(row.id, 't1')
})
