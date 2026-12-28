import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  getSlots, timeToMin, minToString, getBreakSlots, localDateString,
  isBreakActivity, parseSlot, getSlotDuration, getSlotSegments,
  hasOverlapWithBreaks, getSuggestedWorkStart, calculateRemainingTime,
  getDaySchedule, durationMins, esc, hexToRgba,
  THEMES, accessibleAccent, contrastRatio, fmt12, fmtSlot12, categoryName,
  dayTypeLabel, enumerateDates, reportBreakRows, reportDaySummary,
} from '../src/lib/helpers.js'

test('getSlots: on-hour start, partial first/last, invalid range', () => {
  assert.deepEqual(getSlots('09:00', '12:00'), ['09:00 - 10:00', '10:00 - 11:00', '11:00 - 12:00'])
  assert.deepEqual(getSlots('08:30', '10:30'), ['08:30 - 09:00', '09:00 - 10:00', '10:00 - 10:30'])
  assert.deepEqual(getSlots('09:00', '09:30'), ['09:00 - 09:30'])
  assert.deepEqual(getSlots('18:00', '09:00'), [])
  assert.deepEqual(getSlots('09:00', '09:00'), [])
})

test('timeToMin/minToString round-trip and garbage', () => {
  assert.equal(timeToMin('08:30'), 510)
  assert.equal(timeToMin('24:00'), 1440)
  assert.equal(timeToMin(''), 0)
  assert.equal(timeToMin(null), 0)
  assert.equal(timeToMin('abc'), 0)
  assert.equal(minToString(510), '08:30')
  assert.equal(minToString(1440), '24:00')
})

test('getBreakSlots: overlap minutes per slot', () => {
  const slots = getSlots('09:00', '18:00')
  assert.deepEqual(
    getBreakSlots({ breakSlots: [{ start: '13:00', end: '13:30' }] }, slots),
    [{ slot: '13:00 - 14:00', duration: 30 }])
  assert.deepEqual(
    getBreakSlots({ breakSlots: [{ start: '12:45', end: '13:15' }] }, slots),
    [{ slot: '12:00 - 13:00', duration: 15 }, { slot: '13:00 - 14:00', duration: 15 }])
  assert.deepEqual(getBreakSlots({}, slots), [])
  assert.deepEqual(getBreakSlots(null, slots), [])
  assert.deepEqual(getBreakSlots({ breakSlots: [{ start: '14:00', end: '13:00' }] }, slots), [])
})

test('getBreakSlots: overlapping breaks merge, one entry per slot, capped', () => {
  const slots = getSlots('09:00', '18:00')
  // Regression: used to emit duplicate 13:00 entries (60 + 30) -> duplicate break rows
  assert.deepEqual(
    getBreakSlots({ breakSlots: [{ start: '13:00', end: '14:00' }, { start: '13:30', end: '14:30' }] }, slots),
    [{ slot: '13:00 - 14:00', duration: 60 }, { slot: '14:00 - 15:00', duration: 30 }])
})

test('localDateString uses local calendar fields', () => {
  assert.equal(localDateString(new Date(2026, 0, 5, 23, 59)), '2026-01-05')
  assert.equal(localDateString(new Date(2026, 11, 31, 0, 1)), '2026-12-31')
})

test('isBreakActivity: flag, category id, renamed, null-safe', () => {
  assert.equal(isBreakActivity({ is_break: true, category: 'Work' }), true)
  assert.equal(isBreakActivity({ category: 'Break' }), true)
  assert.equal(isBreakActivity({ category: 'Work' }), false)
  assert.equal(isBreakActivity(null), false)
  assert.equal(isBreakActivity({ category: 'Work' }, null), false)
})

test('parseSlot/getSlotDuration null-safe', () => {
  assert.deepEqual(parseSlot('09:00 - 10:00'), { start: '09:00', end: '10:00' })
  assert.equal(getSlotDuration('08:30 - 09:00'), 30)
  assert.equal(getSlotDuration(null), 0)
})

test('getSlotSegments: break + log leave correct availability', () => {
  const seg = getSlotSegments('13:00 - 14:00',
    [{ start: '13:00', end: '13:30' }],
    [{ duration: 30, work_start: '13:30', category: 'Work' }])
  assert.deepEqual(seg.available, [])
  const seg2 = getSlotSegments('09:00 - 10:00', [],
    [{ duration: 30, work_start: '09:00', category: 'Work' }])
  assert.deepEqual(seg2.available, [{ start: 570, end: 600 }])
})

test('getSlotSegments: log outside slot is clipped, not counted', () => {
  const seg = getSlotSegments('09:00 - 10:00', [],
    [{ duration: 60, work_start: '08:00', category: 'Work' }])
  assert.deepEqual(seg.available, [{ start: 540, end: 600 }])
  assert.deepEqual(seg.occupied, [])
})

test('hasOverlapWithBreaks: touching edges do not overlap', () => {
  const breaks = [{ start: '13:00', end: '13:30' }]
  assert.equal(hasOverlapWithBreaks(750, 780, breaks, '12:00 - 13:00'), false) // ends at break start (clipped out of slot)
  assert.equal(hasOverlapWithBreaks(780, 800, breaks, '13:00 - 14:00'), true)
  assert.equal(hasOverlapWithBreaks(810, 840, breaks, '13:00 - 14:00'), false) // starts at break end
})

test('getSuggestedWorkStart: first fitting gap or null', () => {
  assert.equal(getSuggestedWorkStart('09:00 - 10:00', [], []), '09:00')
  assert.equal(getSuggestedWorkStart('13:00 - 14:00', [{ start: '13:00', end: '13:30' }], []), '13:30')
  assert.equal(getSuggestedWorkStart('13:00 - 14:00', [{ start: '13:00', end: '14:00' }], []), null)
})

test('calculateRemainingTime clamps at zero and ignores negatives', () => {
  assert.equal(calculateRemainingTime({ slotDuration: 60, breaks: [{ duration: 30 }], logs: [{ duration: 20 }] }), 10)
  assert.equal(calculateRemainingTime({ slotDuration: 60, breaks: [{ duration: 90 }], logs: [] }), 0)
  assert.equal(calculateRemainingTime({ slotDuration: 60, breaks: [], logs: [{ duration: -30 }] }), 60)
})

test('durationMins: missing -> 60, explicit 0 -> 0', () => {
  assert.equal(durationMins({ duration: 45 }), 45)
  assert.equal(durationMins({ duration: 0 }), 0)
  assert.equal(durationMins({ duration: null }), 60)
  assert.equal(durationMins({}), 60)
  assert.equal(durationMins(null), 60)
  assert.equal(durationMins({ duration: -10 }), 0)
})

test('esc does not double-escape React text', () => {
  assert.equal(esc('A & B <x>'), 'A & B <x>')
  assert.equal(esc(null), '')
  assert.equal(esc(0), '0')
})

test('hexToRgba invalid hex falls back instead of NaN', () => {
  assert.equal(hexToRgba('#3b82f6', 0.5), 'rgba(59,130,246,0.5)')
  assert.equal(hexToRgba('red', 0.5), 'rgba(59,130,246,0.5)')
  assert.equal(hexToRgba(null, 0.5), 'rgba(59,130,246,0.5)')
})

const SETTINGS = {
  workStart: '08:30', workEnd: '17:30',
  breakSlots: [{ start: '13:00', end: '14:00' }],
  dayOverrides: {
    '2026-12-28': { workStart: '09:00', workEnd: '19:30', breakSlots: [{ start: '13:00', end: '13:30' }] },
    '2026-12-29': { type: 'leave' },
    '2026-12-30': { type: 'holiday', workEnd: '19:30' },
    '2026-12-31': { type: 'dayoff' },
    '2027-01-01': { type: 'bogus' },
    '2027-01-02': { workStart: '25:99', workEnd: 'tea' },
    '2027-01-03': { breakSlots: [] },
  },
}

test('getDaySchedule: no override = usual schedule', () => {
  const s = getDaySchedule(SETTINGS, '2026-12-27')
  assert.equal(s.type, 'work'); assert.equal(s.isWorkingDay, true)
  assert.equal(s.workStart, '08:30'); assert.equal(s.workEnd, '17:30')
  assert.equal(s.isOverride, false); assert.equal(s.isOvertime, false)
  assert.equal(getDaySchedule(null, '2026-12-27').workStart, '09:00')
  assert.equal(getDaySchedule(undefined, undefined).workEnd, '18:00')
})

test('getDaySchedule: late start + overtime + shortened break', () => {
  const s = getDaySchedule(SETTINGS, '2026-12-28')
  assert.equal(s.lateStart, true)
  assert.equal(s.isOvertime, true)
  assert.equal(s.overtimeMins, 120)
  assert.deepEqual(s.breakSlots, [{ start: '13:00', end: '13:30' }])
  assert.equal(getSlots(s.workStart, s.workEnd).length, 11)
})

test('getDaySchedule: holiday/leave/dayoff and preserved times', () => {
  assert.equal(getDaySchedule(SETTINGS, '2026-12-29').isWorkingDay, false)
  const hol = getDaySchedule(SETTINGS, '2026-12-30')
  assert.equal(hol.type, 'holiday'); assert.equal(hol.workEnd, '19:30')
  assert.equal(getDaySchedule(SETTINGS, '2026-12-31').type, 'dayoff')
  assert.equal(getDaySchedule(SETTINGS, '2027-01-01').type, 'work')
})

test('getDaySchedule: invalid override times fall back; skipped breaks stay empty', () => {
  const s = getDaySchedule(SETTINGS, '2027-01-02')
  assert.equal(s.workStart, '08:30'); assert.equal(s.workEnd, '17:30')
  assert.deepEqual(getDaySchedule(SETTINGS, '2027-01-03').breakSlots, [])
})

test('getDaySchedule: non-working weekday is day off unless overridden', () => {
  const settings = { ...SETTINGS, workingDays: [1, 2, 3, 4, 5, 6], dayOverrides: {} }
  assert.equal(getDaySchedule(settings, '2026-12-27').type, 'dayoff') // Sunday
  assert.equal(getDaySchedule(settings, '2026-12-28').type, 'work') // Monday
  const explicit = { ...settings, dayOverrides: { '2026-12-27': { type: 'work' } } }
  assert.equal(getDaySchedule(explicit, '2026-12-27').isWorkingDay, true)
  const overtime = { ...settings, dayOverrides: { '2026-12-27': { workEnd: '19:30' } } }
  assert.equal(getDaySchedule(overtime, '2026-12-27').isWorkingDay, true)
})

test('accessibleAccent: every theme accent reaches WCAG AA text contrast in both modes', () => {
  for (const t of THEMES) {
    for (const mode of ['dark', 'light']) {
      const surface = mode === 'light' ? '#f1f5f9' : '#111827'
      for (const raw of [t.ac, t.ac2]) {
        const adj = accessibleAccent(raw, mode)
        assert.ok(contrastRatio(adj, surface) >= 4.5, `${t.name} ${raw} in ${mode}: ${adj} = ${contrastRatio(adj, surface).toFixed(2)}`)
        // Button/avatar text sits on the accent gradient: black in dark
        // mode, white in light mode (--on-ac token).
        const onAc = mode === 'light' ? '#ffffff' : '#000000'
        assert.ok(contrastRatio(onAc, adj) >= 4.5, `${t.name} on-accent text in ${mode}`)
      }
    }
  }
  assert.equal(accessibleAccent('not-a-colour', 'light'), 'not-a-colour')
})

test('fmt12 converts 24h storage times to 12h AM/PM display', () => {
  assert.equal(fmt12('00:00'), '12:00 AM')
  assert.equal(fmt12('08:30'), '8:30 AM')
  assert.equal(fmt12('12:00'), '12:00 PM')
  assert.equal(fmt12('13:05'), '1:05 PM')
  assert.equal(fmt12('18:00'), '6:00 PM')
  assert.equal(fmt12('23:59'), '11:59 PM')
  assert.equal(fmt12(0), '12:00 AM')
  assert.equal(fmt12(13 * 60 + 30), '1:30 PM')
  assert.equal(fmt12(24 * 60), '12:00 AM')
  assert.equal(fmt12(''), '')
  assert.equal(fmt12(null), '')
  assert.equal(fmt12('bad'), 'bad')
})

test('fmtSlot12 formats slot ranges for display and reports', () => {
  assert.equal(fmtSlot12('09:00 - 10:00'), '9:00 AM – 10:00 AM')
  assert.equal(fmtSlot12('12:00 - 13:00'), '12:00 PM – 1:00 PM')
  assert.equal(fmtSlot12('17:00 - 18:00'), '5:00 PM – 6:00 PM')
  assert.equal(fmtSlot12(''), '')
})

test('dayTypeLabel + enumerateDates', () => {
  assert.equal(dayTypeLabel('work'), 'Working day')
  assert.equal(dayTypeLabel('holiday'), 'Holiday')
  assert.equal(dayTypeLabel('leave'), 'Leave')
  assert.equal(dayTypeLabel('dayoff'), 'Day off')
  assert.equal(dayTypeLabel('bogus'), 'Working day')
  assert.deepEqual(enumerateDates('2026-12-28', '2026-12-30'),
    ['2026-12-28', '2026-12-29', '2026-12-30'])
  assert.deepEqual(enumerateDates('2026-12-28', '2026-12-28'), ['2026-12-28'])
  assert.deepEqual(enumerateDates('2026-12-30', '2026-12-28'), [])
  assert.deepEqual(enumerateDates('bad', '2026-12-28'), [])
  assert.deepEqual(enumerateDates('2026-02-30', '2026-03-01'), [])
  assert.deepEqual(enumerateDates('2000-01-01', '2099-12-31'), []) // over cap
  assert.equal(enumerateDates('2026-01-01', '2026-12-31').length, 365)
})

const REPORT_SETTINGS = {
  workStart: '08:30', workEnd: '17:30',
  breakSlots: [{ start: '13:00', end: '13:30' }],
  workingDays: [1, 2, 3, 4, 5, 6],
  dayOverrides: {
    '2026-12-29': { type: 'leave' },
    '2026-12-30': { type: 'holiday' },
    '2026-12-31': { breakSlots: [] }, // worked through break
    '2027-01-02': { breakSlots: [{ start: '13:15', end: '13:45' }] }, // edited break
  },
}

test('reportBreakRows: past working day with no rows captures scheduled break', () => {
  assert.deepEqual(reportBreakRows(REPORT_SETTINGS, '2026-12-28', []),
    [{ start: '13:00', end: '13:30', duration: 30, label: 'Scheduled break' }])
})

test('reportBreakRows: holiday/leave/day-off/worked-through give no break rows', () => {
  assert.deepEqual(reportBreakRows(REPORT_SETTINGS, '2026-12-30', []), []) // holiday
  assert.deepEqual(reportBreakRows(REPORT_SETTINGS, '2026-12-29', []), []) // leave
  assert.deepEqual(reportBreakRows(REPORT_SETTINGS, '2026-12-27', []), []) // Sunday day off
  assert.deepEqual(reportBreakRows(REPORT_SETTINGS, '2026-12-31', []), []) // break skipped
})

test('reportBreakRows: logged break rows are not double-counted', () => {
  const materialised = [{ name: 'Break', category: 'Break', is_break: true, duration: 30, slot: '13:00 - 14:00' }]
  assert.deepEqual(reportBreakRows(REPORT_SETTINGS, '2026-12-28', materialised), [])
  // Edited break 1:15–1:45 materialised as slot 1–2 PM / 30m also fully covers.
  assert.deepEqual(reportBreakRows(REPORT_SETTINGS, '2027-01-02', materialised), [])
  const manual = [{ name: 'Lunch', category: 'Break', duration: 15, work_start: '13:00', slot: '13:00 - 14:00' }]
  assert.deepEqual(reportBreakRows(REPORT_SETTINGS, '2026-12-28', manual),
    [{ start: '13:15', end: '13:30', duration: 15, label: 'Scheduled break' }])
})

test('reportBreakRows: work overlapping the break window reduces it', () => {
  const worked = [{ name: 'Deploy', category: 'Work', duration: 30, work_start: '13:00', slot: '13:00 - 14:00' }]
  assert.deepEqual(reportBreakRows(REPORT_SETTINGS, '2026-12-28', worked), [])
  const partial = [{ name: 'Call', category: 'Meeting', duration: 10, work_start: '13:10', slot: '13:00 - 14:00' }]
  assert.deepEqual(reportBreakRows(REPORT_SETTINGS, '2026-12-28', partial), [
    { start: '13:00', end: '13:10', duration: 10, label: 'Scheduled break' },
    { start: '13:20', end: '13:30', duration: 10, label: 'Scheduled break' },
  ])
})

test('reportDaySummary: types, work/break totals, overtime, late start', () => {
  const acts = [
    { name: 'ERP screens', category: 'Work', duration: 120, work_start: '09:00', slot: '09:00 - 10:00' },
    { name: 'Standup', category: 'Meeting', duration: 30, work_start: '11:00', slot: '11:00 - 12:00' },
  ]
  const mon = reportDaySummary(REPORT_SETTINGS, '2026-12-28', acts)
  assert.equal(mon.type, 'work'); assert.equal(mon.label, 'Working day')
  assert.equal(mon.workMins, 150); assert.equal(mon.breakMins, 30)
  assert.equal(mon.scheduledBreakMins, 30); assert.equal(mon.activityCount, 2)

  const hol = reportDaySummary(REPORT_SETTINGS, '2026-12-30', [])
  assert.equal(hol.type, 'holiday'); assert.equal(hol.label, 'Holiday')
  assert.equal(hol.workMins, 0); assert.equal(hol.breakMins, 0)
  assert.equal(reportDaySummary(REPORT_SETTINGS, '2026-12-29', []).label, 'Leave')
  assert.equal(reportDaySummary(REPORT_SETTINGS, '2026-12-27', []).label, 'Day off')

  const ot = { ...REPORT_SETTINGS, dayOverrides: { '2026-12-28': { workStart: '09:00', workEnd: '19:30' } } }
  const s = reportDaySummary(ot, '2026-12-28', [])
  assert.equal(s.overtimeMins, 120); assert.equal(s.isOvertime, true); assert.equal(s.lateStart, true)
  // Precomputed override (future dates) suppresses synthesis.
  assert.equal(reportDaySummary(REPORT_SETTINGS, '2026-12-28', [], [], []).breakMins, 0)
})

test('categoryName resolves custom category ids to display names', () => {
  const cats = [{ id: 'Work', name: 'Work' }, { id: 'login_1798391883217', name: 'Login' }]
  assert.equal(categoryName(cats, 'login_1798391883217'), 'Login')
  assert.equal(categoryName(cats, 'Work'), 'Work')
  assert.equal(categoryName([], 'login_1798391883217'), 'Login')
  assert.equal(categoryName([], 'Break'), 'Break')
  assert.equal(categoryName(cats, ''), '')
})
