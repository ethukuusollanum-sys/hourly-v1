import { useEffect, useMemo, useState } from 'react'
import { X, Palmtree, CalendarOff, Briefcase, Sun } from 'lucide-react'
import TimePicker from './TimePicker'
import useDialogFocus from '../hooks/useDialogFocus'
import { getDaySchedule, timeToMin, minToString, parseSlot, fmt12 } from '../lib/helpers'

export const DAY_TYPES = [
  { id: 'work', label: 'Working day', icon: Briefcase },
  { id: 'holiday', label: 'Holiday', icon: Sun },
  { id: 'leave', label: 'Leave', icon: Palmtree },
  { id: 'dayoff', label: 'Day off', icon: CalendarOff },
]

export function dayTypeLabel(type) {
  return DAY_TYPES.find(t => t.id === type)?.label || 'Working day'
}

const sameBreaks = (a, b) =>
  JSON.stringify((a || []).map(x => [x.start, x.end]).sort()) ===
  JSON.stringify((b || []).map(x => [x.start, x.end]).sort())

/**
 * Editor for one date's schedule override (overtime, edited/skipped breaks,
 * late arrival, holiday/leave/day off). onSave receives the override object
 * to store at settings.dayOverrides[date], or null to delete the override
 * (back to the usual schedule). Returns a promise/result from the parent;
 * the modal closes only when onSave resolves without an error.
 */
export default function DayScheduleModal({ open, date, settings, dayLogs, onClose, onSave }) {
  const schedule = useMemo(() => getDaySchedule(settings, date), [settings, date])
  const [type, setType] = useState('work')
  const [start, setStart] = useState('09:00')
  const [end, setEnd] = useState('18:00')
  const [breaks, setBreaks] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const modalRef = useDialogFocus(open, onClose)

  // Seed the draft from the effective schedule each time the editor opens.
  useEffect(() => {
    if (!open) return
    setType(schedule.type)
    setStart(schedule.workStart)
    setEnd(schedule.workEnd)
    setBreaks(schedule.breakSlots.map(b => ({ ...b })))
    setError('')
    setSaving(false)
  }, [open, date])

  const outsideLogs = useMemo(() => {
    if (type !== 'work') return []
    return (dayLogs || []).filter(a => {
      if (a.is_break || !a.slot) return false
      const { start: s, end: e } = parseSlot(a.slot)
      return timeToMin(s) < timeToMin(start) || timeToMin(e) > timeToMin(end)
    })
  }, [dayLogs, start, end, type])

  if (!open) return null

  function validate() {
    if (type !== 'work') return ''
    if (!start || !end) return 'Set both start and end times'
    if (timeToMin(end) <= timeToMin(start)) return 'End time must be after start time'
    if (timeToMin(end) > timeToMin('23:59')) return 'End time cannot be later than 11:59 PM'
    const sortedBreaks = [...breaks].sort((a, b) => timeToMin(a.start) - timeToMin(b.start))
    for (let i = 1; i < sortedBreaks.length; i++) {
      if (timeToMin(sortedBreaks[i].start) < timeToMin(sortedBreaks[i - 1].end)) {
        return 'Breaks cannot overlap each other'
      }
    }
    for (const b of breaks) {
      if (!b.start || !b.end) return 'Each break needs a start and end time'
      if (timeToMin(b.end) <= timeToMin(b.start)) return 'Break end must be after break start'
      if (timeToMin(b.start) < timeToMin(start) || timeToMin(b.end) > timeToMin(end)) {
        return 'Breaks must be within the day’s start and end times'
      }
    }
    return ''
  }

  function buildOverride() {
    // Keep any time fields that differ from the usual schedule, even on a
    // non-working day, so switching back to Working day restores them.
    const override = {}
    if (type !== 'work') override.type = type
    // Explicitly working on a usual day off (e.g. Sunday) must persist even
    // when the times match the usual schedule.
    else if (Array.isArray(settings?.workingDays) &&
             !settings.workingDays.includes(new Date(date + 'T12:00:00').getDay())) {
      override.type = 'work'
    }
    if (start !== schedule.defaultStart) override.workStart = start
    if (end !== schedule.defaultEnd) override.workEnd = end
    if (!sameBreaks(breaks, schedule.defaultBreaks)) {
      override.breakSlots = breaks.map(b => ({ start: b.start, end: b.end }))
    }
    return Object.keys(override).length ? override : null
  }

  async function handleSave(override) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      const result = await onSave(override)
      if (result?.error) {
        setError('Could not save. Please try again.')
        setSaving(false)
        return
      }
      onClose()
    } catch {
      setError('Could not save. Please try again.')
      setSaving(false)
    }
  }

  function save() {
    const err = validate()
    if (err) { setError(err); return }
    handleSave(buildOverride())
  }

  const skippedBreaks = breaks.length === 0 && schedule.defaultBreaks.length > 0

  return (
    <div className="ov" onClick={onClose}>
      <div
        className="modal"
        ref={modalRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Adjust schedule for ${date}`}
        onClick={e => e.stopPropagation()}
      >
        <div className="mh">
          <div>
            <h2 className="mt2">Adjust day</h2>
            <div className="ms">{date} · usual {fmt12(schedule.defaultStart)}–{fmt12(schedule.defaultEnd)}</div>
          </div>
          <button className="ib" onClick={onClose} style={{ width: 40, height: 40 }} aria-label="Close">
            <X size={15} />
          </button>
        </div>

        <div className="mb2">
          <div className="fd">
            <label id="ds-type-label">Day type</label>
            <div className="cg" role="group" aria-labelledby="ds-type-label" style={{ gap: 6 }}>
              {DAY_TYPES.map(t => {
                const Icon = t.icon
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`chip chip-lg${type === t.id ? ' on' : ''}`}
                    aria-pressed={type === t.id}
                    onClick={() => setType(t.id)}
                  >
                    <Icon size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    {t.label}
                  </button>
                )
              })}
            </div>
          </div>

          {type !== 'work' ? (
            <div className="infbox">
              <div>
                <div className="infbox-title">{dayTypeLabel(type)} — no tracking needed</div>
                <div className="infbox-text">
                  The timeline and scheduled breaks are hidden for this date. Any logs already
                  added stay visible, and you can switch back to a working day anytime.
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="cg" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="chip chip-lg"
                  onClick={() => setEnd(minToString(Math.min(timeToMin('23:59'), timeToMin(end || schedule.defaultEnd) + 60)))}
                >
                  +1h overtime
                </button>
                {schedule.defaultBreaks.length > 0 && (
                  <button
                    type="button"
                    className={`chip chip-lg${skippedBreaks ? ' on' : ''}`}
                    aria-pressed={skippedBreaks}
                    onClick={() => setBreaks(skippedBreaks ? schedule.defaultBreaks.map(b => ({ ...b })) : [])}
                  >
                    {skippedBreaks ? 'Breaks skipped today' : 'Skip breaks today'}
                  </button>
                )}
              </div>

              <div className="tc2">
                <div className="fd">
                  <label htmlFor="ds-start">Arrived / Start</label>
                  <TimePicker id="ds-start" value={start} onChange={setStart} style={{ width: '100%' }} />
                </div>
                <div className="fd">
                  <label htmlFor="ds-end">Leave / End</label>
                  <TimePicker id="ds-end" value={end} onChange={setEnd} style={{ width: '100%' }} />
                </div>
              </div>
              {timeToMin(end) > timeToMin(schedule.defaultEnd) && (
                <div style={{ fontSize: 12, color: 'var(--ac)' }}>
                  Overtime: {timeToMin(end) - timeToMin(schedule.defaultEnd)}m beyond your usual {fmt12(schedule.defaultEnd)} finish.
                </div>
              )}
              {timeToMin(start) > timeToMin(schedule.defaultStart) && (
                <div style={{ fontSize: 12, color: 'var(--tx2)' }}>
                  Late start: arriving {fmt12(start)} instead of {fmt12(schedule.defaultStart)}.
                </div>
              )}

              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--tx2)', marginBottom: 8 }}>
                  Breaks <span style={{ color: 'var(--tx3)', fontWeight: 400, fontSize: 11 }}>(edit or remove if you worked through)</span>
                </div>
                {breaks.length === 0 && (
                  <div style={{ fontSize: 12, color: 'var(--tx3)', marginBottom: 6 }}>No breaks this day — the full day is available to log work.</div>
                )}
                {breaks.map((b, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                    <TimePicker ariaLabel={`Break ${i + 1} start`} value={b.start} style={{ flex: 1 }}
                      onChange={v => setBreaks(breaks.map((x, j) => j === i ? { ...x, start: v } : x))} />
                    <span style={{ color: 'var(--tx3)', fontSize: 11 }}>&rarr;</span>
                    <TimePicker ariaLabel={`Break ${i + 1} end`} value={b.end} style={{ flex: 1 }}
                      onChange={v => setBreaks(breaks.map((x, j) => j === i ? { ...x, end: v } : x))} />
                    <button
                      type="button"
                      className="ib del"
                      style={{ flexShrink: 0, width: 40, height: 40 }}
                      aria-label={`Remove break ${i + 1}`}
                      onClick={() => setBreaks(breaks.filter((_, j) => j !== i))}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn bs bsm"
                  style={{ marginTop: 4 }}
                  onClick={() => setBreaks([...breaks, { start: '', end: '' }])}
                >
                  + Add break
                </button>
              </div>

              {outsideLogs.length > 0 && (
                <div className="errmsg" role="alert" style={{ color: 'var(--or)' }}>
                  {outsideLogs.length} log{outsideLogs.length === 1 ? '' : 's'} outside these hours will be
                  hidden from the timeline (still counted in stats).
                </div>
              )}
            </>
          )}

          {error && <div className="errmsg" role="alert">{error}</div>}
        </div>

        <div className="mf" style={{ justifyContent: 'space-between' }}>
          {schedule.isOverride ? (
            <button type="button" className="btn bs" disabled={saving} onClick={() => handleSave(null)}>
              Reset to usual schedule
            </button>
          ) : <span />}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn bs" disabled={saving} onClick={onClose}>Cancel</button>
            <button type="button" className="btn bp" disabled={saving} onClick={save}>
              {saving ? 'Saving…' : 'Save day'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
