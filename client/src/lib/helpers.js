export const DEFAULT_CATEGORIES = [
  { id: 'Work', name: 'Work', icon: 'briefcase', color: '#3b82f6' },
  { id: 'Break', name: 'Break', icon: 'coffee', color: '#f97316' },
  { id: 'Meeting', name: 'Meeting', icon: 'video', color: '#a855f7' },
  { id: 'Learning', name: 'Learning', icon: 'book', color: '#00d4aa' },
]

export const THEMES = [
  { name: 'Teal', ac: '#00d4aa', ac2: '#0099ff' },
  { name: 'Blue', ac: '#3b82f6', ac2: '#6366f1' },
  { name: 'Purple', ac: '#a855f7', ac2: '#ec4899' },
  { name: 'Green', ac: '#22c55e', ac2: '#10b981' },
  { name: 'Orange', ac: '#f97316', ac2: '#f43f5e' },
  { name: 'Rose', ac: '#f43f5e', ac2: '#a855f7' },
  { name: 'Cyan', ac: '#06b6d4', ac2: '#3b82f6' },
  { name: 'Amber', ac: '#eab308', ac2: '#f97316' },
]

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function getSlots(start, end) {
  const startMin = timeToMin(start)
  const endMin = timeToMin(end)
  if (endMin <= startMin) return []

  const slots = []

  const nextHour = Math.ceil(startMin / 60) * 60
  const firstEnd = Math.min(nextHour, endMin)

  if (firstEnd > startMin) {
    slots.push(`${start} - ${minToString(firstEnd)}`)
  }

  let current = firstEnd
  while (current + 60 <= endMin) {
    const next = current + 60
    slots.push(`${minToString(current)} - ${minToString(next)}`)
    current = next
  }

  if (current < endMin) {
    slots.push(`${minToString(current)} - ${end}`)
  }

  return slots
}

export function timeToMin(t) {
  if (!t || !t.includes(':')) return 0
  const [h, m] = t.split(':').map(n => parseInt(n, 10))
  if (isNaN(h) || isNaN(m)) return 0
  return h * 60 + m
}

export function getBreakSlots(settings, allSlots) {
  const slots = settings?.breakSlots
  if (!slots || !Array.isArray(slots) || !slots.length || !Array.isArray(allSlots)) return []
  // Merge overlapping/adjacent break windows first: two overlapping breaks
  // must not double-count minutes or emit duplicate entries for one slot
  // (duplicates made useBreakSync insert duplicate break rows).
  const windows = slots
    .filter(b => b?.start && b?.end && timeToMin(b.end) > timeToMin(b.start))
    .map(b => ({ start: timeToMin(b.start), end: timeToMin(b.end) }))
    .sort((a, b) => a.start - b.start)
  const merged = []
  for (const w of windows) {
    const last = merged[merged.length - 1]
    if (last && w.start <= last.end) last.end = Math.max(last.end, w.end)
    else merged.push({ ...w })
  }
  const out = []
  for (const slot of allSlots) {
    const { start, end } = parseSlot(slot)
    const sStart = timeToMin(start)
    const sEnd = timeToMin(end)
    let overlap = 0
    for (const w of merged) {
      overlap += Math.max(0, Math.min(w.end, sEnd) - Math.max(w.start, sStart))
    }
    if (overlap > 0) out.push({ slot, duration: Math.min(overlap, sEnd - sStart) })
  }
  return out
}

export function weekStart() {
  const d = new Date()
  d.setDate(d.getDate() - d.getDay())
  d.setHours(0, 0, 0, 0)
  return d
}

export function formatDate(str) {
  return new Date(str + 'T12:00:00').toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  })
}

export function H(min) { return Math.floor(min / 60) }
export function M(min) { return min % 60 }

// All call sites render the result as a React text child, which React
// escapes itself. HTML-escaping here double-escaped user text
// ("A & B" displayed as "A &amp; B"), so this is now a plain stringifier.
export function esc(str) {
  if (str == null) return ''
  return String(str)
}

export function hexToRgba(hex, a) {
  try {
    const r = parseInt(hex.slice(1, 3), 16)
    const g = parseInt(hex.slice(3, 5), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    if ([r, g, b].some(Number.isNaN)) return `rgba(59,130,246,${a})`
    return `rgba(${r},${g},${b},${a})`
  } catch {
    return `rgba(59,130,246,${a})`
  }
}

// Accent themes are picked as vivid brand colours. Used raw as *text* they
// fail WCAG AA in light mode (e.g. amber #eab308 on white = 1.92:1) and a
// couple fail in dark mode too (purple #a855f7 on surface = 4.48:1).
// applyTheme therefore nudges the accent's lightness — hue preserved —
// until it reaches 4.5:1 against the surface it will sit on. The stored
// theme stays the original brand colour; only the CSS variables change.
function hexRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
function relLuminance([r, g, b]) {
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
export function contrastRatio(hexA, hexB) {
  const a = hexRgb(hexA); const b = hexRgb(hexB)
  if (!a || !b) return 1
  const [hi, lo] = [relLuminance(a), relLuminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
export function accessibleAccent(hex, mode) {
  const rgb = hexRgb(hex)
  if (!rgb) return hex
  // Worst-case surface accent text sits on: sf2 in light, sf in dark.
  const surface = mode === 'light' ? '#f1f5f9' : '#111827'
  let [r, g, b] = rgb
  const toHex = () => '#' + [r, g, b].map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')
  for (let i = 0; i < 60 && contrastRatio(toHex(), surface) < 4.5; i++) {
    if (mode === 'light') { r *= 0.94; g *= 0.94; b *= 0.94 }
    else { r += (255 - r) * 0.06; g += (255 - g) * 0.06; b += (255 - b) * 0.06 }
  }
  return toHex()
}

export function applyTheme(t) {
  if (!t?.ac || !t?.ac2) return
  const root = document.documentElement
  const mode = root.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
  const ac = accessibleAccent(t.ac, mode)
  const ac2 = accessibleAccent(t.ac2, mode)
  root.style.setProperty('--ac', ac)
  root.style.setProperty('--ac2', ac2)
  const [r1, g1, b1] = hexRgb(ac) || [0, 212, 170]
  root.style.setProperty('--acbg', `rgba(${r1},${g1},${b1},.08)`)
  root.style.setProperty('--acbd', `rgba(${r1},${g1},${b1},.22)`)
  const meta = document.getElementById('theme_meta')
  if (meta) meta.content = ac
  localStorage.setItem('ht_theme', JSON.stringify(t))
}

export function applyMode(mode) {
  document.documentElement.setAttribute('data-theme', mode)
  localStorage.setItem('ht_mode', mode)
  // Accent lightness depends on the mode, so re-derive it for the new one.
  try {
    const saved = localStorage.getItem('ht_theme')
    if (saved) applyTheme(JSON.parse(saved))
  } catch { /* corrupted saved theme: keep CSS defaults */ }
}

export function loadMode() {
  const saved = localStorage.getItem('ht_mode')
  const mode = saved === 'light' || saved === 'dark' ? saved : 'dark'
  document.documentElement.setAttribute('data-theme', mode)
  // Apply the saved accent before first paint too (auth screens included),
  // adjusted for the mode so light mode never flashes a raw vivid accent.
  try {
    const theme = localStorage.getItem('ht_theme')
    if (theme) applyTheme(JSON.parse(theme))
  } catch { /* corrupted saved theme: keep CSS defaults */ }
  return mode
}

export const ROW_COLORS = [
  'FFF3F4F6', 'FFE8EAF0', 'FFDDDEE8', 'FFD5D7E3', 'FFD0D3E2', 'FFD4D6E8',
  'FFDBD9EE', 'FFE4DCF0', 'FFEEE0F0', 'FFF5E3ED', 'FFF8E5E8', 'FFFBE8E0',
  'FFFEF0D6', 'FFFDF5CC', 'FFF8F6C5', 'FFF0F5C5', 'FFE6F2CB', 'FFDCEFD5',
  'FFD4EDE2', 'FFD3EBEF', 'FFD7E8F4', 'FFDEE5F4', 'FFE3E3F0', 'FFE9E8F0',
]

export function sortByCreatedAsc(a, b) {
  return (a.created_at || '') < (b.created_at || '') ? -1 : (a.created_at || '') > (b.created_at || '') ? 1 : 0
}

// Local calendar date (YYYY-MM-DD). Never use toISOString() for calendar
// dates: it is UTC, so "today" flips hours early/late depending on timezone.
export function localDateString(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getToday() {
  return localDateString()
}

// A break is identified by the is_break flag (scheduled break rows) or the
// built-in Break category id — never by the category's display name, which
// the user can rename.
export function isBreakActivity(activity, categories = []) {
  if (!activity) return false
  if (activity.is_break) return true
  if (activity.category === 'Break') return true
  const cat = (Array.isArray(categories) ? categories : []).find(c => c.id === activity.category)
  return cat?.name === 'Break'
}

export function parseSlot(slot) {
  const [s, e] = String(slot || '').split(' - ')
  return { start: s || '00:00', end: e || s || '00:00' }
}

export function getSlotDuration(slot) {
  const { start, end } = parseSlot(slot)
  return timeToMin(end) - timeToMin(start)
}

export function getSlotSegments(slot, breakConfigs, logs) {
  const { start: slotStart, end: slotEnd } = parseSlot(slot)
  const sMin = timeToMin(slotStart)
  const eMin = timeToMin(slotEnd)

  const breakWindows = []
  for (const bc of breakConfigs || []) {
    const bStart = timeToMin(bc.start)
    const bEnd = timeToMin(bc.end)
    const overlapStart = Math.max(bStart, sMin)
    const overlapEnd = Math.min(bEnd, eMin)
    if (overlapEnd > overlapStart) {
      breakWindows.push({ start: overlapStart, end: overlapEnd })
    }
  }

  breakWindows.sort((a, b) => a.start - b.start)
  const mergedBreaks = []
  for (const bw of breakWindows) {
    if (mergedBreaks.length && bw.start <= mergedBreaks[mergedBreaks.length - 1].end) {
      mergedBreaks[mergedBreaks.length - 1].end = Math.max(mergedBreaks[mergedBreaks.length - 1].end, bw.end)
    } else {
      mergedBreaks.push({ ...bw })
    }
  }

  const occupied = mergedBreaks.map(b => ({ ...b, type: 'break' }))

  const logsWithStart = []
  const logsWithoutStart = []

  for (const log of logs || []) {
    if (log.is_break) continue
    const dur = parseInt(log.duration) || 0
    if (dur <= 0) continue
    if (log.work_start) {
      logsWithStart.push(log)
    } else {
      logsWithoutStart.push(log)
    }
  }

  for (const log of logsWithStart) {
    const wStart = timeToMin(log.work_start)
    const dur = parseInt(log.duration) || 0
    const segType = log.category === 'Break' ? 'break' : 'work'
    const segStart = Math.max(wStart, sMin)
    const segEnd = Math.min(wStart + dur, eMin)
    if (segEnd > segStart) occupied.push({ start: segStart, end: segEnd, type: segType, activity: log })
  }
  occupied.sort((a, b) => a.start - b.start)

  const merged = []
  for (const o of occupied) {
    if (merged.length && o.type === merged[merged.length - 1].type && o.start <= merged[merged.length - 1].end) {
      if (o.end > merged[merged.length - 1].end) {
        merged[merged.length - 1].end = o.end
      }
    } else {
      merged.push({ ...o })
    }
  }

  if (logsWithoutStart.length) {
    logsWithoutStart.sort((a, b) => (a.created_at || '') < (b.created_at || '') ? -1 : 1)
    for (const log of logsWithoutStart) {
      const dur = parseInt(log.duration) || 0
      const segType = log.category === 'Break' ? 'break' : 'work'
      let cursor = sMin
      let placed = false
      for (let i = 0; i < merged.length; i++) {
        if (merged[i].start > cursor && cursor + dur <= merged[i].start) {
          merged.splice(i, 0, { start: cursor, end: cursor + dur, type: segType, activity: log })
          placed = true
          break
        }
        cursor = Math.max(cursor, merged[i].end)
      }
      if (!placed && cursor + dur <= eMin) {
        merged.push({ start: cursor, end: cursor + dur, type: segType, activity: log })
      }
    }
  }

  const available = []
  let cursor = sMin
  for (const seg of merged) {
    if (seg.start > cursor) {
      available.push({ start: cursor, end: seg.start })
    }
    cursor = Math.max(cursor, seg.end)
  }
  if (cursor < eMin) {
    available.push({ start: cursor, end: eMin })
  }

  return { breaks: mergedBreaks, occupied: merged, available }
}

export function hasOverlapWithBreaks(workStartMin, workEndMin, breakConfigs, slot) {
  const { start: slotStart, end: slotEnd } = parseSlot(slot)
  const sMin = timeToMin(slotStart)
  const eMin = timeToMin(slotEnd)
  for (const bc of breakConfigs || []) {
    const bStart = Math.max(timeToMin(bc.start), sMin)
    const bEnd = Math.min(timeToMin(bc.end), eMin)
    if (bEnd > bStart && workStartMin < bEnd && workEndMin > bStart) {
      return true
    }
  }
  return false
}

export function getSuggestedWorkStart(slot, breakConfigs, logs, minDuration = 1) {
  const { start: slotStart } = parseSlot(slot)
  const segments = getSlotSegments(slot, breakConfigs, logs)
  const sMin = timeToMin(slotStart)
  const available = segments.available
  if (!available.length) return null
  for (const gap of available) {
    if (gap.end - gap.start >= minDuration) {
      const h = Math.floor(gap.start / 60)
      const m = gap.start % 60
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    }
  }
  return null
}

export function minToString(min) {
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

// Display-only 12-hour format. Storage stays 24h "HH:MM" everywhere
// (slots, settings, DB); only what the user reads goes through here.
// Accepts "HH:MM" or minutes since midnight. Invalid input returns as-is.
export function fmt12(input) {
  let total
  if (typeof input === 'number' && Number.isFinite(input)) total = input
  else if (typeof input === 'string' && /^\d{1,2}:\d{2}$/.test(input.trim())) total = timeToMin(input.trim())
  else return input ?? ''
  total = ((Math.round(total) % 1440) + 1440) % 1440
  const h24 = Math.floor(total / 60)
  const m = total % 60
  const ampm = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 || 12
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`
}

// "09:00 - 10:00" -> "9:00 AM – 10:00 AM"
export function fmtSlot12(slot) {
  if (!slot || typeof slot !== 'string') return slot ?? ''
  const { start, end } = parseSlot(slot)
  if (!start || !end) return slot
  return `${fmt12(start)} – ${fmt12(end)}`
}

export function calculateRemainingTime({ slotDuration, breaks, logs }) {
  const breakTotal = (breaks || []).reduce((sum, b) => sum + Math.max(0, b.duration || 0), 0)
  const logTotal = (logs || []).reduce((sum, l) => sum + Math.max(0, l.duration || 0), 0)
  return Math.max(0, slotDuration - breakTotal - logTotal)
}
// Per-day schedule override: settings.dayOverrides[date] may carry any of
// { workStart, workEnd, breakSlots } for days that differ from the usual
// schedule (overtime, worked through break, late arrival). Fields that are
// absent fall back to the defaults in settings. Pure — safe to unit test.
// Minutes for an activity row: missing/invalid duration falls back to the
// DB default (60), but an explicit 0/negative counts as 0, not 60.
export function durationMins(activity) {
  const d = parseInt(activity?.duration, 10)
  return Number.isNaN(d) ? 60 : Math.max(0, d)
}

function isValidTime(t) {
  if (typeof t !== 'string') return false
  const m = /^(\d{1,2}):(\d{2})$/.exec(t)
  if (!m) return false
  const h = Number(m[1]); const min = Number(m[2])
  return min < 60 && (h < 24 || (h === 24 && min === 0))
}

export function getDaySchedule(settings, date) {
  const defaultStart = settings?.workStart || '09:00'
  const defaultEnd = settings?.workEnd || '18:00'
  const defaultBreaks = Array.isArray(settings?.breakSlots) ? settings.breakSlots : []
  const override = (date && settings?.dayOverrides && typeof settings.dayOverrides === 'object')
    ? settings.dayOverrides[date]
    : null
  const has = key => !!override && Object.prototype.hasOwnProperty.call(override, key) && override[key] != null
  const workStart = has('workStart') && isValidTime(override.workStart) ? override.workStart : defaultStart
  const workEnd = has('workEnd') && isValidTime(override.workEnd) ? override.workEnd : defaultEnd
  const breakSlots = has('breakSlots') && Array.isArray(override.breakSlots) ? override.breakSlots : defaultBreaks
  let type = ['holiday', 'leave', 'dayoff'].includes(override?.type) ? override.type : 'work'
  // Non-working weekdays (Settings > Working days) are days off by default,
  // unless the user explicitly marked the date as a working day or set
  // per-day times/breaks for it (e.g. Sunday overtime).
  const workingDays = Array.isArray(settings?.workingDays) ? settings.workingDays : null
  if (type === 'work' && override?.type !== 'work' && workingDays && date &&
      !has('workStart') && !has('workEnd') && !has('breakSlots')) {
    const weekday = new Date(date + 'T12:00:00').getDay()
    if (!Number.isNaN(weekday) && !workingDays.includes(weekday)) type = 'dayoff'
  }
  return {
    type,
    isWorkingDay: type === 'work',
    workStart,
    workEnd,
    breakSlots,
    defaultStart,
    defaultEnd,
    defaultBreaks,
    isOverride: has('workStart') || has('workEnd') || has('breakSlots') || type !== 'work',
    isOvertime: timeToMin(workEnd) > timeToMin(defaultEnd),
    overtimeMins: Math.max(0, timeToMin(workEnd) - timeToMin(defaultEnd)),
    lateStart: timeToMin(workStart) > timeToMin(defaultStart),
    earlyStart: timeToMin(workStart) < timeToMin(defaultStart),
  }
}

// ── Report helpers ────────────────────────────────────────────────────────
// Reports (Excel export, Weekly Report) must show day types and break time
// even for days the app was never opened: scheduled breaks are only
// materialised as is_break rows for "today" (useBreakSync), so past days
// have no break rows. These pure helpers reconstruct the missing pieces
// from the effective schedule without double-counting logged rows.

// Display name for a stored category value. Default categories store their
// name as the id ("Work"), custom ones store a generated id
// ("login_1798391883217") with the real name in profile.categories.
// Deleted categories fall back to prettifying the id, never showing the
// raw timestamp suffix.
export function categoryName(categories, value) {
  if (!value) return ''
  const found = (categories || []).find(c => c.id === value || c.name === value)
  if (found?.name) return found.name
  const base = String(value).replace(/_\d{10,}$/, '')
  return base.charAt(0).toUpperCase() + base.slice(1)
}

export function dayTypeLabel(type) {
  return { work: 'Working day', holiday: 'Holiday', leave: 'Leave', dayoff: 'Day off' }[type] || 'Working day'
}

// Inclusive YYYY-MM-DD list. [] for invalid/reversed input or ranges
// longer than maxDays (callers fall back to activity/override dates).
export function enumerateDates(from, to, maxDays = 366) {
  const valid = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    localDateString(new Date(s + 'T12:00:00')) === s
  if (!valid(from) || !valid(to) || from > to) return []
  const start = new Date(from + 'T12:00:00')
  const count = Math.round((new Date(to + 'T12:00:00') - start) / 86400000) + 1
  if (count > maxDays) return []
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(start)
    d.setDate(d.getDate() + i)
    return localDateString(d)
  })
}

function mergeWindows(windows) {
  const sorted = windows.filter(w => w.end > w.start).sort((a, b) => a.start - b.start)
  const merged = []
  for (const w of sorted) {
    const last = merged[merged.length - 1]
    if (last && w.start <= last.end) last.end = Math.max(last.end, w.end)
    else merged.push({ ...w })
  }
  return merged
}

// Minutes-since-midnight interval an activity occupies. Exact when
// work_start is stored; otherwise inferred from the slot start (the same
// convention Daily Logs uses). null when there is no usable start.
function activityInterval(activity) {
  const dur = durationMins(activity)
  if (dur <= 0) return null
  let start = null
  if (isValidTime(activity?.work_start)) start = timeToMin(activity.work_start)
  else if (typeof activity?.slot === 'string' && activity.slot.includes(' - ')) {
    start = timeToMin(parseSlot(activity.slot).start)
  }
  if (start == null) return null
  return { start, end: Math.min(1440, start + dur) }
}

// Scheduled break time for one date that is NOT already covered by a
// logged row. Coverage subtracted: logged breaks (so a materialised
// is_break row is never counted twice) and logged work overlapping the
// break window (worked through that part). Returns storage-format rows
// [{ start, end, duration, label: 'Scheduled break' }]; [] on
// holiday/leave/day-off and when breaks were skipped for the day.
export function reportBreakRows(settings, date, dayActivities = [], _categories = []) {
  const schedule = getDaySchedule(settings, date)
  if (!schedule.isWorkingDay) return []
  const dayStart = timeToMin(schedule.workStart)
  const dayEnd = timeToMin(schedule.workEnd)
  const windows = mergeWindows((schedule.breakSlots || [])
    .filter(b => isValidTime(b?.start) && isValidTime(b?.end))
    .map(b => ({ start: Math.max(dayStart, timeToMin(b.start)), end: Math.min(dayEnd, timeToMin(b.end)) })))
  if (!windows.length) return []

  const covered = []
  for (const a of dayActivities || []) {
    if (a?.is_break && typeof a.slot === 'string' && a.slot.includes(' - ')) {
      // Materialised break rows carry the slot window + break minutes, not
      // the break's own start (a 1:15–1:45 PM break is slot 1–2 PM, 30m).
      // Coverage is the slot∩schedule overlap, trimmed to the row duration.
      const { start, end } = parseSlot(a.slot)
      let remaining = durationMins(a)
      for (const w of windows) {
        if (remaining <= 0) break
        const s = Math.max(w.start, timeToMin(start))
        const e = Math.min(w.end, timeToMin(end), s + remaining)
        if (e > s) { covered.push({ start: s, end: e }); remaining -= e - s }
      }
      continue
    }
    const iv = activityInterval(a)
    if (iv) covered.push(iv)
  }

  const rows = []
  for (const w of windows) {
    let segments = [w]
    for (const c of mergeWindows(covered)) {
      segments = segments.flatMap(seg => {
        if (c.end <= seg.start || c.start >= seg.end) return [seg]
        const out = []
        if (c.start > seg.start) out.push({ start: seg.start, end: c.start })
        if (c.end < seg.end) out.push({ start: c.end, end: seg.end })
        return out
      })
      if (!segments.length) break
    }
    for (const seg of segments) {
      rows.push({
        start: minToString(seg.start),
        end: minToString(seg.end),
        duration: seg.end - seg.start,
        label: 'Scheduled break',
      })
    }
  }
  return rows
}

// One day's report numbers. breakMins = logged breaks + scheduled break
// time not already covered (see reportBreakRows), so break time is
// captured even when the app was never opened that day. Pass
// precomputedBreakRows to override synthesis (e.g. [] for future dates,
// or rows computed against unfiltered activities in the export).
export function reportDaySummary(settings, date, dayActivities = [], categories = [], precomputedBreakRows) {
  const schedule = getDaySchedule(settings, date)
  const acts = Array.isArray(dayActivities) ? dayActivities : []
  const workActs = acts.filter(a => !isBreakActivity(a, categories))
  const loggedBreakMins = schedule.isWorkingDay
    ? acts.filter(a => isBreakActivity(a, categories)).reduce((s, a) => s + durationMins(a), 0)
    : 0
  const breakRows = precomputedBreakRows !== undefined
    ? precomputedBreakRows
    : reportBreakRows(settings, date, acts, categories)
  const scheduledBreakMins = breakRows.reduce((s, r) => s + r.duration, 0)
  return {
    date,
    type: schedule.type,
    label: dayTypeLabel(schedule.type),
    isWorkingDay: schedule.isWorkingDay,
    workMins: workActs.reduce((s, a) => s + durationMins(a), 0),
    breakMins: loggedBreakMins + scheduledBreakMins,
    loggedBreakMins,
    scheduledBreakMins,
    scheduledBreakRows: breakRows.length,
    activityCount: workActs.length,
    overtimeMins: schedule.isWorkingDay ? schedule.overtimeMins : 0,
    isOvertime: schedule.isWorkingDay && schedule.isOvertime,
    lateStart: schedule.isWorkingDay && schedule.lateStart,
  }
}

// ── Backend-audit helpers ─────────────────────────────────────────────
// Field limits mirrored by DB constraints in supabase/schema.sql §11.
// Validate client-side so users get a clear message instead of a raw
// Postgres constraint error.
export const LIMITS = {
  activityName: 200,
  activityNotes: 2000,
  category: 80,
  profileName: 100,
  role: 60,
  avatarBytes: 2 * 1024 * 1024,
}

export function validateActivityFields({ name, notes, category }) {
  if (!String(name || '').trim()) return 'Activity name is required'
  if (String(name).trim().length > LIMITS.activityName) return `Task name is too long (max ${LIMITS.activityName} characters)`
  if (String(notes || '').length > LIMITS.activityNotes) return `Notes are too long (max ${LIMITS.activityNotes} characters)`
  if (String(category || '').length > LIMITS.category) return 'Category is invalid'
  return null
}

// Settings are one JSONB blob written whole by several screens. To stop
// a stale tab/screen clobbering newer keys (e.g. Settings save wiping a
// day override made on another device), compute only the keys that
// actually changed vs the profile the screen was based on, then apply
// just those onto the freshest settings fetched at save time.
export function settingsPatch(base, next) {
  const b = base && typeof base === 'object' ? base : {}
  const n = next && typeof next === 'object' ? next : {}
  const patch = {}
  for (const key of Object.keys(n)) {
    if (JSON.stringify(b[key]) !== JSON.stringify(n[key])) patch[key] = n[key]
  }
  return patch
}

export function applySettingsPatch(latest, patch) {
  const l = latest && typeof latest === 'object' ? latest : {}
  return { ...l, ...(patch || {}) }
}

// Map raw PostgREST/Postgres errors to safe user messages. Raw DB
// messages leak schema/constraint names and confuse users.
export function friendlyDbError(err, fallback = 'Something went wrong. Check your connection and try again.') {
  if (!err) return fallback
  if (err.code === '23505') return 'That already exists — it may have been saved by another tab or device.'
  if (err.code === '23514') return 'Some values are out of range. Check the form and try again.'
  if (err.code === '42501' || err.code === 'PGRST301') return 'You do not have permission to do that.'
  if (err.code === 'PGRST116') return 'That item no longer exists — refresh and try again.'
  const msg = String(err.message || '')
  if (/failed to fetch|network/i.test(msg)) return 'Network error — check your connection and try again.'
  if (/too many/i.test(msg)) return msg
  if (/invalid join code/i.test(msg)) return 'Invalid join code. Check it and try again.'
  if (/only the team owner/i.test(msg)) return msg
  if (/team name must/i.test(msg)) return msg
  if (/not a member/i.test(msg)) return msg
  return fallback
}
