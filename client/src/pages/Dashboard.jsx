import { useActivities } from '../context/ActivitiesContext'
import { useToast } from '../context/ToastContext'
import { getSlots, getBreakSlots, getSlotDuration, getSlotSegments, getToday, localDateString, isBreakActivity, getDaySchedule, H, M, hexToRgba, esc, sortByCreatedAsc, calculateRemainingTime, minToString, parseSlot, timeToMin, durationMins } from '../lib/helpers'
import { supabase } from '../config/supabase'
import { Pencil, Trash2, Coffee, Clock, Calendar, CircleAlert, ChevronLeft, ChevronRight, CalendarCog, Palmtree, CalendarOff, Sun } from 'lucide-react'
import { useState, useEffect, useMemo } from 'react'
import { useAuth } from '../context/AuthContext'
import useBreakSync from '../hooks/useBreakSync'
import CatIcon from '../components/CatIcon'
import DayScheduleModal, { dayTypeLabel } from '../components/DayScheduleModal'

export default function Dashboard({ profile, onUpdate }) {
  const { user } = useAuth()
  const { myActivities: activities, setActivities, loading } = useActivities()
  const { toast } = useToast()
  const today = getToday()
  const settings = profile?.settings || {}
  const categories = profile?.categories || []

  const [selectedDate, setSelectedDate] = useState(today)
  const [adjustOpen, setAdjustOpen] = useState(false)

  const isToday = selectedDate === today
  const isFuture = selectedDate > today

  const dateLabel = useMemo(() => {
    const d = new Date(selectedDate + 'T12:00:00')
    return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  }, [selectedDate])

  function prevDay() {
    setSelectedDate(prev => {
      const d = new Date(prev + 'T12:00:00')
      d.setDate(d.getDate() - 1)
      return localDateString(d)
    })
  }

  function nextDay() {
    setSelectedDate(prev => {
      const d = new Date(prev + 'T12:00:00')
      d.setDate(d.getDate() + 1)
      return localDateString(d)
    })
  }

  function goToday() {
    setSelectedDate(today)
  }

  const schedule = getDaySchedule(settings, selectedDate)
  const slots = schedule.isWorkingDay ? getSlots(schedule.workStart, schedule.workEnd) : []
  useBreakSync(user, settings, activities, setActivities)
  const breakSlotData = getBreakSlots({ breakSlots: schedule.breakSlots }, slots)
  const breakSlotMap = new Map(breakSlotData.map(d => [d.slot, d.duration]))
  // Drop stale scheduled-break rows that no longer match this day's schedule
  // (break skipped/edited for a past day, or day marked leave/holiday).
  // Today's rows are also corrected in the DB by useBreakSync.
  const ta = activities.filter(a => a.date === selectedDate && (!a.is_break || breakSlotMap.has(a.slot)))
  const wm = ta.filter(a => !isBreakActivity(a, categories)).reduce((s, a) => s + durationMins(a), 0)
  const tm = ta.reduce((s, a) => s + durationMins(a), 0)
  const breakSlots = new Set(breakSlotData.map(d => d.slot))
  const filled = new Set(ta.map(a => a.slot))

  function getCat(id) {
    return categories.find(c => c.id === id) || { id, name: id, icon: 'star', color: '#3b82f6' }
  }

  function openEdit(act) {
    if (window.__activityModal) {
      window.__activityModal.open(act.slot, {
        id: act.id,
        name: act.name,
        category: act.category,
        duration: act.duration,
        notes: act.notes,
        work_start: act.work_start,
        date: act.date,
      })
    }
  }

  async function delActivity(id, name) {
    const confirmed = await window.__confirm(`Delete "${name}"?`, 'Delete Activity')
    if (!confirmed) return
    const { error } = await supabase.from('activities').delete().eq('id', id)
    if (!error) {
      setActivities(prev => prev.filter(a => a.id !== id))
      toast('Deleted', 'inf')
    } else {
      toast('Could not delete. Check your connection.', 'er')
    }
  }

  const overtimeMins = ta
    .filter(a => !isBreakActivity(a, categories) && a.slot && timeToMin(parseSlot(a.slot).start) >= timeToMin(schedule.defaultEnd))
    .reduce((sum, a) => sum + durationMins(a), 0)

  async function saveDayOverride(override) {
    if (!onUpdate) return { error: new Error('No update handler') }
    const dayOverrides = { ...(settings.dayOverrides || {}) }
    if (override) dayOverrides[selectedDate] = override
    else delete dayOverrides[selectedDate]
    const result = await onUpdate({ settings: { ...settings, dayOverrides } })
    if (result?.error) {
      toast('Could not save day schedule', 'er')
    } else {
      toast(override ? 'Day schedule updated' : 'Back to your usual schedule', 'ok')
    }
    return result
  }

  if (loading) {
    return (
      <div className="sg">
        {[1, 2, 3, 4].map(i => <div key={i} className="skel skel-card" />)}
      </div>
    )
  }

  return (
    <>
      <h1 className="sr-only">Dashboard</h1>
      <div className="sg">
        <div className="sc scg">
          <div className="sl2">{isToday ? 'Logged Today' : 'Logged'}</div>
          <div className="sv">{ta.length}<span> tasks</span></div>
          <div className="su2">activities this session</div>
        </div>
        <div className="sc scb">
          <div className="sl2">Work Time</div>
          <div className="sv">{H(wm)}<span>h</span>{M(wm)}<span>m</span></div>
          <div className="su2">{schedule.isOvertime ? `incl. overtime${overtimeMins ? ` (${overtimeMins}m logged)` : ''}` : 'productive hours'}</div>
        </div>
        <div className="sc sco">
          <div className="sl2">Slots Filled</div>
          <div className="sv">{schedule.isWorkingDay ? <>{filled.size}<span>/{slots.length}</span></> : '0'}</div>
          <div className="su2">{schedule.isWorkingDay ? (isToday ? "of today's hours" : 'of scheduled hours') : dayTypeLabel(schedule.type).toLowerCase()}</div>
        </div>
        <div className="sc scp">
          <div className="sl2">Focus Score</div>
          <div className="sv">{tm > 0 ? Math.round((wm / tm) * 100) : 0}<span>%</span></div>
          <div className="su2">work vs break ratio</div>
        </div>
      </div>

      {wm === 0 && schedule.isWorkingDay && (
        <div className="infbox m4">
          <div className="infbox-icon">{ta.length ? <Coffee size={18} /> : <Clock size={18} />}</div>
          <div>
            <div className="infbox-title">{ta.length ? 'Only break time logged' : 'Start tracking your day'}</div>
            <div className="infbox-text">Tap <strong>+ Log</strong> on any time slot below to log what you're working on.</div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="ch">
          <div>
            <div className="ct">{isToday ? "Today's Timeline" : 'Timeline'}</div>
            <div className="cs">
              {schedule.isWorkingDay
                ? `${slots.length} hour slots${schedule.isOverride ? ` · ${schedule.workStart}–${schedule.workEnd}${schedule.isOvertime ? ' · overtime' : ''}${schedule.lateStart ? ' · late start' : ''}` : ''}`
                : `${dayTypeLabel(schedule.type)} · no tracking`}
            </div>
          </div>
          <button type="button" className="btn bs bsm" onClick={() => setAdjustOpen(true)} aria-label={`Adjust schedule for ${selectedDate}`}>
            <CalendarCog size={14} /> Adjust day
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', borderBottom: '1px solid var(--bd)' }}>
          <button className="ib" onClick={prevDay} aria-label="Previous day" style={{ width: 32, height: 32 }}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" aria-label={`Selected date ${selectedDate}. Choose a different date`}
            style={{ textAlign: 'center', cursor: 'pointer', background: 'none', border: 'none', fontFamily: 'var(--fn)', minHeight: 40, padding: '4px 12px' }} onClick={() => {
            const picker = document.createElement('input')
            picker.type = 'date'
            picker.value = selectedDate
            picker.style.display = 'none'
            const cleanup = () => { if (picker.parentNode) document.body.removeChild(picker) }
            picker.addEventListener('change', () => {
              if (picker.value) setSelectedDate(picker.value)
              cleanup()
            })
            picker.addEventListener('cancel', cleanup)
            document.body.appendChild(picker)
            try { picker.showPicker() } catch { picker.click() }
          }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--tx)', fontFamily: 'var(--mo)' }}>{selectedDate}</div>
            <div style={{ fontSize: 10.5, color: isToday ? 'var(--ac)' : 'var(--tx3)', marginTop: 2 }}>
              {isToday ? 'Today' : dateLabel}
            </div>
          </button>
          <div style={{ display: 'flex', gap: 4 }}>
            {!isToday && (
              <button className="ib" onClick={goToday} aria-label="Go to today" style={{ width: 32, height: 32, fontSize: 10, fontFamily: 'var(--mo)', color: 'var(--ac)' }}>
                Today
              </button>
            )}
            <button className="ib" onClick={nextDay} aria-label="Next day" style={{ width: 32, height: 32 }}>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
        {isFuture && (
          <div style={{ padding: '12px 16px', background: 'rgba(244,63,94,.08)', borderBottom: '1px solid var(--bd)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <CircleAlert size={14} color="var(--red)" />
            <span style={{ fontSize: 12, color: 'var(--red)' }}>Future date — logs cannot be added yet, but you can mark holiday/leave or adjust the schedule.</span>
          </div>
        )}
        {isToday && (
          <div style={{ padding: '12px 16px', background: 'rgba(0,212,170,.06)', borderBottom: '1px solid var(--bd)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calendar size={14} color="var(--ac)" />
            <span style={{ fontSize: 12, color: 'var(--tx2)' }}>Viewing today's timeline</span>
          </div>
        )}
        {!isToday && !isFuture && (
          <div style={{ padding: '12px 16px', background: 'rgba(59,130,246,.06)', borderBottom: '1px solid var(--bd)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calendar size={14} color="var(--ac2)" />
            <span style={{ fontSize: 12, color: 'var(--tx2)' }}>Viewing previous day — you can add logs for this date</span>
          </div>
        )}
        {!schedule.isWorkingDay && (
          <div style={{ padding: '28px 16px', textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--ac)', marginBottom: 10 }}>
              {schedule.type === 'leave' ? <Palmtree size={34} /> : schedule.type === 'holiday' ? <Sun size={34} /> : <CalendarOff size={34} />}
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--tx)' }}>
              {dayTypeLabel(schedule.type)} — no tracking {isToday ? 'today' : 'this day'}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--tx2)', marginTop: 6 }}>
              {ta.filter(a => !a.is_break).length
                ? `${ta.filter(a => !a.is_break).length} log(s) already added this day are shown below.`
                : 'Enjoy your time off. Use Adjust day to change this.'}
            </div>
            {ta.filter(a => !a.is_break).length > 0 && (
              <div style={{ textAlign: 'left', marginTop: 16 }}>
                {ta.filter(a => !a.is_break).sort(sortByCreatedAsc).map(a => (
                  <div key={a.id} className="ec" style={{ marginBottom: 6 }}>
                    <div className="edot" style={{ background: getCat(a.category).color }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="en">{esc(a.name)}</div>
                      <div className="eno">{a.slot} · {durationMins(a)}m · {a.category}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {schedule.isWorkingDay && (
        <div className="slot-legend" aria-hidden="true">
          <span><i style={{ background: 'var(--ac)' }} /> Work</span>
          <span><i style={{ background: '#f97316' }} /> Break</span>
          <span><i style={{ background: 'var(--bd)', opacity: 0.6 }} /> Free</span>
        </div>
        )}
        <div>
          {slots.map(slot => {
            const sa = ta.filter(a => a.slot === slot)
              .sort(sortByCreatedAsc)
            const nowMin = new Date().getHours() * 60 + new Date().getMinutes()
            const isn = isToday && nowMin >= timeToMin(parseSlot(slot).start) && nowMin < timeToMin(parseSlot(slot).end)
            const isBreak = breakSlots.has(slot)
            const tasks = sa.filter(a => !a.is_break)
            const workTasks = tasks.filter(a => a.category !== 'Break')
            const breakTasks = tasks.filter(a => a.category === 'Break')
            const slotLimit = getSlotDuration(slot)
            const breakMins = breakSlotMap.get(slot) || 0
            const workMins = workTasks.reduce((s, a) => s + (a.duration || 0), 0)
            const userBreakMins = breakTasks.reduce((s, a) => s + (a.duration || 0), 0)
            const logMins = workMins + userBreakMins
            const availMins = Math.max(0, slotLimit - breakMins - logMins)
            return (
              <div key={slot} className={`tlr${isBreak ? ' brk' : ''}`}>
                <div className="tlt">
                  <span className={`tbg${isn ? ' nw' : ''}`}>
                    {isn ? '▶ ' : ''}{slot.split(' - ')[0]}
                  </span>
                  <div style={{ fontSize: 10.5, fontFamily: 'var(--mo)', color: availMins <= 0 ? 'var(--red)' : 'var(--tx2)', marginTop: 4 }}>
                    {availMins <= 0 ? 'Full' : `${availMins}m free`}
                  </div>
                  {timeToMin(parseSlot(slot).start) >= timeToMin(schedule.defaultEnd) && (
                    <span className="tag" style={{ background: 'var(--acbg)', color: 'var(--ac)', border: '1px solid var(--acbd)', marginTop: 4 }}>Overtime</span>
                  )}
                </div>
                <div
                  className={`tles${availMins > 0 && !isFuture ? ' clickable-slot' : ''}`}
                  onClick={e => {
                    if (availMins <= 0 || isFuture) return
                    if (e.target.closest('.ec') || e.target.closest('.brk-card') || e.target.closest('button')) return
                    if (window.__activityModal) window.__activityModal.open(slot, null, selectedDate)
                  }}
                  style={{ cursor: availMins > 0 && !isFuture ? 'pointer' : 'default' }}
                >
                  {(() => {
                    const segs = getSlotSegments(slot, schedule.breakSlots, sa)
                    const total = timeToMin(parseSlot(slot).end) - timeToMin(parseSlot(slot).start)
                    if (total <= 0) return null

                    const allSegs = []
                    let oi = 0, ai = 0
                    while (oi < segs.occupied.length || ai < segs.available.length) {
                      const o = oi < segs.occupied.length ? segs.occupied[oi] : null
                      const a = ai < segs.available.length ? segs.available[ai] : null
                      if (a && (!o || a.start < o.start)) {
                        allSegs.push({ start: a.start, end: a.end, type: 'available' })
                        ai++
                      } else if (o) {
                        allSegs.push(o)
                        oi++
                      } else {
                        allSegs.push({ start: a.start, end: a.end, type: 'available' })
                        ai++
                      }
                    }

                    if (!allSegs.length) {
                      return <div style={{ flex: 1, height: 18, borderRadius: 6, background: 'var(--bd)' }} />
                    }

                    return (
                      <div style={{ display: 'flex', height: 18, borderRadius: 6, overflow: 'hidden', marginBottom: 3, gap: 1 }}>
                        {allSegs.map((seg, i) => {
                          const pct = ((seg.end - seg.start) / total) * 100
                          if (seg.type === 'available') {
                            return <div key={`seg-${i}`} style={{ width: `${pct}%`, background: 'var(--bd)', opacity: 0.4 }} title={`Available: ${minToString(seg.start)} - ${minToString(seg.end)} (${seg.end - seg.start}m)`} />
                          }
                          const isBreak = seg.type === 'break'
                          const color = isBreak ? '#f97316' : 'var(--ac)'
                          const act = seg.activity
                          const label = isBreak ? 'Break' : (act ? act.name : 'Work')
                          const cat = isBreak ? 'Scheduled Break' : (act ? act.category : 'Work')
                          const startStr = minToString(seg.start)
                          const endStr = minToString(seg.end)
                          const durStr = `${seg.end - seg.start}m`
                          const tip = `${label} (${cat})\n${startStr} → ${endStr}\n${durStr}`
                          return <div key={`seg-${i}`} style={{ width: `${pct}%`, background: color, borderRadius: 0, opacity: isBreak ? 0.7 : 0.85 }} title={tip} />
                        })}
                      </div>
                    )
                  })()}
                  {isBreak && (
                    <div className="ec brk-card">
                      <div className="edot" style={{ background: '#f97316', boxShadow: '0 0 5px #f9731666' }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="en"><Coffee size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} /> Break</div>
                        <div className="eno">Scheduled break · worked through it?</div>
                      </div>
                      <button type="button" className="btn bs bxs" onClick={() => setAdjustOpen(true)} aria-label="Edit breaks for this day">
                        Edit
                      </button>
                    </div>
                  )}
                  {tasks.length ? tasks.map(a => {
                    const cat = getCat(a.category)
                    const col = cat.color
                    const tagBg = hexToRgba(col, 0.12)
                    const tagBd = hexToRgba(col, 0.25)
                    const timeLabel = a.work_start
                      ? `${a.work_start}→${minToString(timeToMin(a.work_start) + durationMins(a))}`
                      : null
                    return (
                      <div key={a.id} className="ec">
                        <div className="edot" style={{ background: col, boxShadow: `0 0 5px ${col}66` }} />
                        <div style={{ flex: 1, minWidth: 0, paddingRight: 40 }}>
                          <div className="en">{esc(a.name)}</div>
                          {a.notes && <div className="eno">{esc(a.notes)}</div>}
                          <div className="em">
                            <span className="tag" style={{ background: tagBg, color: col, border: `1px solid ${tagBd}` }}>
                              <CatIcon icon={cat.icon} size={10} /> {a.category}
                            </span>
                            {timeLabel ? (
                              <span className="edur" title={`${durationMins(a)}min`}>{timeLabel}</span>
                            ) : (
                              <span className="edur"><Clock size={10} style={{ verticalAlign: 'middle', marginRight: 2 }} /> {durationMins(a)}m</span>
                            )}
                          </div>
                        </div>
                        <div className="ea">
                          <button className="ib" onClick={() => openEdit(a)} aria-label={`Edit ${a.name}`}>
                            <Pencil size={12} />
                          </button>
                          <button className="ib del" onClick={() => delActivity(a.id, a.name)} aria-label={`Delete ${a.name}`}>
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    )
                  }) : !isBreak && null}
                </div>
                <div className="tla">
                  <button className={`btn ${availMins <= 0 || isFuture ? 'bg2' : 'bs'} bxs`}
                    disabled={availMins <= 0 || isFuture}
                    onClick={() => {
                      if (window.__activityModal) window.__activityModal.open(slot, null, selectedDate)
                    }}>
                    {isFuture ? 'Future' : availMins <= 0 ? 'Slot Full' : '+ Log'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
      {schedule.isWorkingDay && ta.some(a => !a.is_break && !slots.includes(a.slot)) && (
        <div className="card" style={{ marginTop: 12, padding: 16 }}>
          <div className="ct">Outside current schedule</div>
          <div className="cs" style={{ marginBottom: 10 }}>
            These logs fall outside this day's current hours (schedule may have changed). They still count in your totals.
          </div>
          {ta.filter(a => !a.is_break && !slots.includes(a.slot)).sort(sortByCreatedAsc).map(a => (
            <div key={a.id} className="ec" style={{ marginBottom: 6 }}>
              <div className="edot" style={{ background: getCat(a.category).color }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="en">{esc(a.name)}</div>
                <div className="eno">{a.slot} · {durationMins(a)}m · {a.category}</div>
              </div>
              <button className="ib" onClick={() => openEdit(a)} aria-label={`Edit ${a.name}`}><Pencil size={12} /></button>
              <button className="ib del" onClick={() => delActivity(a.id, a.name)} aria-label={`Delete ${a.name}`}><Trash2 size={12} /></button>
            </div>
          ))}
        </div>
      )}
      <DayScheduleModal
        open={adjustOpen}
        date={selectedDate}
        settings={settings}
        dayLogs={ta}
        onClose={() => setAdjustOpen(false)}
        onSave={saveDayOverride}
      />
    </>
  )
}