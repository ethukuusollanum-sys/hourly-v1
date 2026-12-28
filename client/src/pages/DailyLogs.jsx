import { useState, useMemo } from 'react'
import { useActivities } from '../context/ActivitiesContext'
import { DAYS, MONTHS, formatDate, getToday, localDateString, isBreakActivity, H, M, hexToRgba, esc, timeToMin, durationMins, getDaySchedule, getSlots, getBreakSlots, parseSlot, fmt12, categoryName } from '../lib/helpers'
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { supabase } from '../config/supabase'
import { useToast } from '../context/ToastContext'
import CatIcon from '../components/CatIcon'

export default function DailyLogs({ profile }) {
  const { myActivities: activities, setActivities, loading } = useActivities()
  const { toast } = useToast()
  const categories = profile?.categories || []

  const [calYear, setCalYear] = useState(new Date().getFullYear())
  const [calMonth, setCalMonth] = useState(new Date().getMonth())
  const [selectedDate, setSelectedDate] = useState(getToday())

  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const tomorrowStr = localDateString(tomorrow)

  const datesWithLogs = useMemo(() => new Set(activities.map(a => a.date)), [activities])

  function getCat(id) {
    return categories.find(c => c.id === id) || { id, name: categoryName(categories, id), icon: 'star', color: '#3b82f6' }
  }

  function calNav(dir) {
    let m = calMonth + dir
    let y = calYear
    if (m > 11) { m = 0; y++ }
    if (m < 0) { m = 11; y-- }
    setCalMonth(m)
    setCalYear(y)
  }

  const today = getToday()
  const firstDay = new Date(calYear, calMonth, 1).getDay()
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate()
  const daysInPrev = new Date(calYear, calMonth, 0).getDate()

  function renderCalendar() {
    const cells = []
    for (let i = 0; i < firstDay; i++) {
      cells.push(<div key={`prev-${i}`} className="cal-day other-month">{daysInPrev - firstDay + 1 + i}</div>)
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      const isTod = dateStr === today
      const isSel = dateStr === selectedDate
      const hasLog = datesWithLogs.has(dateStr)
      cells.push(
        <button
          type="button"
          key={d}
          className={`cal-day${isTod ? ' today' : ''}${isSel ? ' sel' : ''}${hasLog ? ' has-log' : ''}`}
          onClick={() => setSelectedDate(dateStr)}
          aria-label={`${dateStr}${hasLog ? ', has activities' : ''}`}
          aria-pressed={isSel}
          aria-current={isTod ? 'date' : undefined}
        >{d}</button>
      )
    }
    const remaining = (7 - ((firstDay + daysInMonth) % 7)) % 7
    for (let i = 1; i <= remaining; i++) {
      cells.push(<div key={`next-${i}`} className="cal-day other-month">{i}</div>)
    }
    return cells
  }

  function navDay(dir) {
    const d = new Date(selectedDate + 'T12:00:00')
    d.setDate(d.getDate() + dir)
    const ns = localDateString(d)
    if (dir > 0 && ns > tomorrowStr) return
    setSelectedDate(ns)
    setCalYear(d.getFullYear())
    setCalMonth(d.getMonth())
  }

  // Exclude scheduled-break rows that no longer match this date's schedule
  // (past day marked leave / breaks edited after the row was created).
  const daySchedule = getDaySchedule(profile?.settings, selectedDate)
  const validBreakSlots = new Set(
    daySchedule.isWorkingDay
      ? getBreakSlots({ breakSlots: daySchedule.breakSlots }, getSlots(daySchedule.workStart, daySchedule.workEnd)).map(b => b.slot)
      : [])
  const dayActs = activities
    .filter(a => a.date === selectedDate && (!a.is_break || validBreakSlots.has(a.slot)))
    .sort((a, b) =>
      timeToMin(a.work_start || parseSlot(a.slot).start) - timeToMin(b.work_start || parseSlot(b.slot).start))
  const isToday = selectedDate === today
  const dayTm = dayActs.reduce((s, a) => s + durationMins(a), 0)
  const dayWm = dayActs.filter(a => !isBreakActivity(a, categories)).reduce((s, a) => s + durationMins(a), 0)

  async function delActivity(id, name) {
    const confirmed = await window.__confirm(`Delete "${name}"?`, 'Delete Activity')
    if (!confirmed) return
    const { data: rows, error } = await supabase.from('activities').delete().eq('id', id).eq('user_id', profile.id).select('id')
    if (!error && rows?.length) {
      setActivities(prev => prev.filter(a => a.id !== id))
      toast('Deleted', 'inf')
    } else {
      toast('Could not delete. Check your connection.', 'er')
    }
  }

  return (
    <>
      <h1 className="sr-only">Daily Logs</h1>
      <div className="card m4">
        <div className="ch">
          <div className="ct">Calendar</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button className="ib" onClick={() => calNav(-1)} aria-label="Previous month"><ChevronLeft size={14} /></button>
            <span style={{ fontSize: 13, fontWeight: 600, minWidth: 120, textAlign: 'center' }}>
              {MONTHS[calMonth]} {calYear}
            </span>
            <button className="ib" onClick={() => calNav(1)} aria-label="Next month"><ChevronRight size={14} /></button>
          </div>
        </div>
        <div style={{ padding: '14px 16px' }}>
          <div className="cal-grid">
            {DAYS.map(d => <div key={d} className="cal-hdr" aria-label={d}>{d.slice(0, 1)}</div>)}
            {renderCalendar()}
          </div>
        </div>
      </div>

      <div className="sh2" style={{ marginBottom: 14, justifyContent: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn bs bsm" onClick={() => navDay(-1)} aria-label="Previous day">
            <ChevronLeft size={13} /> Prev
          </button>
          <div style={{ textAlign: 'center', minWidth: 200 }}>
            <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--tx)' }}>
              {formatDate(selectedDate)}
              {isToday && <span style={{ fontSize: '10.5px', color: 'var(--ac)', fontFamily: 'var(--mo)', marginLeft: 6 }}>TODAY</span>}
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--tx2)', marginTop: 2 }}>
              {dayActs.length} tasks · {H(dayTm)}h {M(dayTm)}m · {dayTm > 0 ? Math.round((dayWm / dayTm) * 100) : 0}% focus
            </div>
          </div>
          <button className="btn bs bsm" onClick={() => navDay(1)} disabled={selectedDate >= tomorrowStr} aria-label="Next day">
            Next <ChevronRight size={13} />
          </button>
        </div>
      </div>

      {loading && !activities.length ? (
        <div className="card" role="status" aria-label="Loading logs" style={{ padding: 18 }}>
          {[1, 2, 3].map(i => <div key={i} className="skel skel-line" aria-hidden="true" style={{ height: 34 }} />)}
        </div>
      ) : !dayActs.length ? (
        <div className="card empty-state">
          <div className="empty-state-title">No activities on this day</div>
          <div className="empty-state-text">{isToday ? 'Log your first hour from the Dashboard timeline.' : 'Pick another date, or add a log for this day from the Dashboard.'}</div>
        </div>
      ) : (
        <div className="card">
          <div>
            {dayActs.map(a => {
              const cat = getCat(a.category)
              const col = cat.color
              const tagBg = hexToRgba(col, 0.12)
              const tagBd = hexToRgba(col, 0.25)
              return (
                <div key={a.id} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '9px 18px', borderBottom: '1px solid var(--bd)',
                }}>
                  <div style={{
                    width: 148, fontFamily: 'var(--mo)', fontVariantNumeric: 'tabular-nums', fontSize: 11,
                    color: 'var(--tx2)', flexShrink: 0,
                  }}>{(() => {
                    const start = a.work_start || parseSlot(a.slot).start
                    const endMin = timeToMin(start) + durationMins(a)
                    return `${fmt12(start)}–${fmt12(endMin)} · ${durationMins(a)}m`
                  })()}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--tx)', overflowWrap: 'anywhere' }}>
                      {esc(a.name)}
                    </div>
                    {a.notes && <div style={{ fontSize: '11.5px', color: 'var(--tx2)', marginTop: 1 }}>{esc(a.notes)}</div>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                    <span className="tag" style={{ background: tagBg, color: 'var(--tx)', border: `1px solid ${tagBd}` }}>
                      <CatIcon icon={cat.icon} size={10} /> {cat.name}
                    </span>
                    <button className="ib del" onClick={() => delActivity(a.id, a.name)} style={{ opacity: 0.7 }} aria-label={`Delete ${a.name}`}>
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}