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

export function applyTheme(t) {
  const root = document.documentElement
  root.style.setProperty('--ac', t.ac)
  root.style.setProperty('--ac2', t.ac2)
  const r1 = parseInt(t.ac.slice(1, 3), 16)
  const g1 = parseInt(t.ac.slice(3, 5), 16)
  const b1 = parseInt(t.ac.slice(5, 7), 16)
  root.style.setProperty('--acbg', `rgba(${r1},${g1},${b1},.08)`)
  root.style.setProperty('--acbd', `rgba(${r1},${g1},${b1},.22)`)
  const meta = document.getElementById('theme_meta')
  if (meta) meta.content = t.ac
  localStorage.setItem('ht_theme', JSON.stringify(t))
}

export function applyMode(mode) {
  document.documentElement.setAttribute('data-theme', mode)
  localStorage.setItem('ht_mode', mode)
}

export function loadMode() {
  const saved = localStorage.getItem('ht_mode')
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.setAttribute('data-theme', saved)
    return saved
  }
  return 'dark'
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
