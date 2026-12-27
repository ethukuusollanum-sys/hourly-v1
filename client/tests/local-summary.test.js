import { test } from 'node:test'
import assert from 'node:assert/strict'
import localProvider, { computeStats } from '../src/lib/ai/providers/local.js'

const SETTINGS = {
  workStart: '09:00', workEnd: '18:00', workingDays: [1, 2, 3, 4, 5],
  breakSlots: [{ start: '13:00', end: '13:30' }],
}
const RANGE = { start: '2026-12-21', end: '2026-12-27' } // Mon..Sun
const act = (date, duration, extra = {}) => ({
  date, duration, category: 'Work', name: 'Task', slot: '09:00 - 10:00', ...extra,
})

test('computeStats: totals, focus, active days', () => {
  const s = computeStats([
    act('2026-12-21', 120), act('2026-12-22', 60),
    act('2026-12-22', 30, { category: 'Break', is_break: true, slot: '13:00 - 14:00' }),
  ], [], SETTINGS, RANGE)
  assert.equal(s.totalWork, 180)
  assert.equal(s.totalBreak, 30)
  assert.equal(s.focusScore, 86)
  assert.equal(s.activeDays, 2)
})

test('computeStats: min day is smallest positive day, not 0 (regression)', () => {
  const s = computeStats([act('2026-12-21', 120), act('2026-12-22', 60)], [], SETTINGS, RANGE)
  assert.equal(s.maxDayMins, 120)
  assert.equal(s.minDayMins, 60)
})

test('computeStats: zero-duration log counts 0, outside-range ignored', () => {
  const s = computeStats([
    act('2026-12-21', 0), act('2026-12-20', 600), act('2026-12-28', 600),
  ], [], SETTINGS, RANGE)
  assert.equal(s.totalWork, 0)
})

test('computeStats: empty and null inputs do not crash', () => {
  const s = computeStats([], null, null, RANGE)
  assert.equal(s.totalTracked, 0)
  assert.equal(s.focusScore, 0)
  assert.equal(computeStats(null, null, null, RANGE).totalWork, 0)
})

test('computeStats: scheduled breaks exclude leave/holiday days', () => {
  const settings = { ...SETTINGS, dayOverrides: { '2026-12-22': { type: 'leave' }, '2026-12-23': { breakSlots: [] } } }
  const s = computeStats([act('2026-12-21', 60)], [], settings, RANGE)
  // Mon-Fri = 5 working dates; Tue leave (0), Wed breaks skipped (0) -> 3 x 30
  assert.equal(s.schedBreakMins, 90)
})

test('computeStats: idle gap uses previous session duration', () => {
  const s = computeStats([
    act('2026-12-21', 30, { slot: '09:00 - 10:00' }),
    act('2026-12-21', 30, { slot: '11:00 - 12:00' }),
  ], [], SETTINGS, RANGE)
  assert.equal(s.idleGaps, 1)
  assert.equal(s.idleMinutes, 90) // 11:00 - (09:00+30m)
})

test('generate: weekly summary text has no double-counted break sum', async () => {
  const { summary } = await localProvider.generate({
    type: 'weekly',
    activities: [act('2026-12-21', 120), act('2026-12-21', 30, { category: 'Break', is_break: true })],
    categories: [], settings: SETTINGS, dateRange: RANGE,
  })
  assert.match(summary, /Break time totaled 30m \(2h 30m scheduled\)/)
  assert.doesNotMatch(summary, /scheduled \+/)
})

test('generate: no data -> null summary, no recommendations', async () => {
  const { summary, recommendations } = await localProvider.generate({
    type: 'daily', activities: [], categories: [], settings: SETTINGS, dateRange: RANGE,
  })
  assert.equal(summary, null)
  assert.deepEqual(recommendations, [])
})
