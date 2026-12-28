import { useState, useMemo, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useActivities } from '../context/ActivitiesContext'
import { useToast } from '../context/ToastContext'
import { getSlots, getBreakSlots, getToday, localDateString, isBreakActivity, getDaySchedule, DAYS, H, M, esc, timeToMin, weekStart as wsFn, durationMins, fmt12, fmtSlot12 } from '../lib/helpers'
import SummaryCard from '../components/SummaryCard'
import CatIcon from '../components/CatIcon'
import { Download, ChevronLeft, ChevronRight, Share2, Calendar, ListChecks, ArrowRight, ChevronDown } from 'lucide-react'

export default function WeeklyReport({ profile }) {
  const { myActivities: activities, loading } = useActivities()
  const { toast } = useToast()
  const navigate = useNavigate()
  const categories = profile?.categories || []
  const [weekOffset, setWeekOffset] = useState(0)
  const [animKey, setAnimKey] = useState(0)
  const [showDetail, setShowDetail] = useState(false)
  const contentRef = useRef(null)

  const weekRange = useMemo(() => {
    const w = wsFn()
    w.setDate(w.getDate() + weekOffset * 7)
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(w)
      d.setDate(d.getDate() + i)
      return localDateString(d)
    })
    return days
  }, [weekOffset])

  const weekLabel = useMemo(() => {
    const start = new Date(weekRange[0] + 'T12:00:00')
    const end = new Date(weekRange[6] + 'T12:00:00')
    const opts = { month: 'short', day: 'numeric' }
    const yOpts = { year: 'numeric' }
    const sameMonth = start.getMonth() === end.getMonth()
    return sameMonth
      ? `${start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${end.toLocaleDateString('en-US', { day: 'numeric', year: 'numeric' })}`
      : `${start.toLocaleDateString('en-US', opts)} – ${end.toLocaleDateString('en-US', { ...opts, year: 'numeric' })}`
  }, [weekRange])

  const isCurrentWeek = weekOffset === 0

  const wa = useMemo(() => activities.filter(a => weekRange.includes(a.date)), [activities, weekRange])

  const settings = profile?.settings || {}
  const breakConfigs = settings?.breakSlots || []
  const workStart = settings?.workStart || '09:00'
  const workEnd = settings?.workEnd || '18:00'
  const workingDays = settings?.workingDays || [1, 2, 3, 4, 5, 6]

  const workingDaysInWeek = useMemo(() =>
    weekRange.filter(d =>
      workingDays.includes(new Date(d + 'T12:00:00').getDay()) &&
      getDaySchedule(settings, d).isWorkingDay),
  [weekRange, workingDays, settings?.dayOverrides])

  const scheduledBreakInfo = useMemo(() => {
    // Per-date effective schedule: skipped/edited breaks and leave/holiday
    // days contribute their real scheduled minutes, not the usual day's.
    let totalMins = 0
    let maxBreak = 0
    for (const d of workingDaysInWeek) {
      const sched = getDaySchedule(settings, d)
      const data = getBreakSlots({ breakSlots: sched.breakSlots }, getSlots(sched.workStart, sched.workEnd))
      totalMins += data.reduce((s, b) => s + (b.duration || 0), 0)
      for (const b of sched.breakSlots) {
        maxBreak = Math.max(maxBreak, timeToMin(b.end) - timeToMin(b.start))
      }
    }
    return { totalMins, sessionsPerDay: breakConfigs.length, maxBreak }
  }, [breakConfigs, workingDaysInWeek, settings?.dayOverrides])

  const stats = useMemo(() => {
    // Breaks are counted from logged rows only. Scheduled breaks are already
    // materialised as is_break rows by useBreakSync, so adding the schedule
    // again would double-count them and inflate empty/future weeks.
    const loggedWork = wa.filter(a => !isBreakActivity(a, categories))
      .reduce((s, a) => s + durationMins(a), 0)
    const loggedBreaks = wa.filter(a => isBreakActivity(a, categories) && getDaySchedule(settings, a.date).isWorkingDay)
      .reduce((s, a) => s + durationMins(a), 0)
    const loggedBreakSessions = wa.filter(a => isBreakActivity(a, categories) && getDaySchedule(settings, a.date).isWorkingDay).length

    const workingDayCount = workingDaysInWeek.length
    const schedMins = scheduledBreakInfo.totalMins

    const totalBreaks = loggedBreaks
    const totalTracked = loggedWork + totalBreaks
    const focusScore = totalTracked > 0 ? Math.round((loggedWork / totalTracked) * 100) : 0

    const workSessions = wa.filter(a => !isBreakActivity(a, categories)).length
    const breakSessions = loggedBreakSessions
    const activeDays = workingDaysInWeek.filter(d => wa.some(a => a.date === d && !a.is_break)).length

    const dayMins = workingDaysInWeek.map(d =>
      wa.filter(a => a.date === d).reduce((s, a) => s + durationMins(a), 0)
    )
    const maxDay = Math.max(...dayMins, 0)
    const positiveDayMins = dayMins.filter(x => x > 0)
    const minDay = positiveDayMins.length ? Math.min(...positiveDayMins) : 0
    const maxDayIdx = dayMins.indexOf(maxDay)
    const minDayIdx = activeDays > 0 ? dayMins.indexOf(minDay) : -1
    const offDays = weekRange.length - workingDayCount

    const sessionDurs = wa
      .filter(a => !isBreakActivity(a, categories))
      .map(a => durationMins(a))
    const breakDurs = wa
      .filter(a => isBreakActivity(a, categories))
      .map(a => durationMins(a))

    const longestWork = sessionDurs.length ? Math.max(...sessionDurs) : 0
    const longestBreak = breakDurs.length ? Math.max(...breakDurs) : 0

    const taskCount = {}
    wa.filter(a => !a.is_break).forEach(a => { taskCount[a.name] = (taskCount[a.name] || 0) + 1 })
    const mostFreq = Object.entries(taskCount).sort((a, b) => b[1] - a[1])[0]

    return {
      total: totalTracked, work: loggedWork, breaks: totalBreaks,
      workSessions, breakSessions, activeDays, focusScore,
      maxDay, minDay, maxDayIdx, minDayIdx, longestWork, longestBreak,
      mostFreq: mostFreq || null, dayMins,
      schedMins, loggedBreaks, workingDayCount, offDays,
    }
  }, [wa, categories, weekRange, scheduledBreakInfo, workingDaysInWeek, settings?.dayOverrides])

  function goWeek(offset) {
    setWeekOffset(offset)
    setAnimKey(k => k + 1)
  }

  const workingDayLabels = useMemo(() => workingDaysInWeek.map(d => DAYS[new Date(d + 'T12:00:00').getDay()]), [workingDaysInWeek])

  const catMap = useMemo(() => {
    const m = {}
    wa.forEach(a => {
      if (a.is_break && !getDaySchedule(settings, a.date).isWorkingDay) return
      m[a.category] = (m[a.category] || 0) + durationMins(a)
    })
    return m
  }, [wa, scheduledBreakInfo, workingDaysInWeek])

  const slots = [...new Set([
    ...getSlots(workStart, workEnd),
    ...wa.map(a => a.slot).filter(Boolean),
  ])].sort((a, b) => timeToMin(a.split(' - ')[0]) - timeToMin(b.split(' - ')[0]))

  function getCat(id) {
    return categories.find(c => c.id === id) || { id, name: id, icon: 'star', color: '#3b82f6' }
  }

  async function handleShare() {
    const text = `Weekly Report (${weekLabel})\nWork: ${H(stats.work)}h ${M(stats.work)}m | Break: ${H(stats.breaks)}h ${M(stats.breaks)}m\nFocus Score: ${stats.focusScore}% | Activities: ${wa.length}\nLogged by Hourly Tracker`
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Weekly Report', text })
      } catch (e) {
        if (e?.name !== 'AbortError') toast('Could not share report', 'er')
      }
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      toast('Report copied to clipboard', 'inf')
    } catch {
      toast('Could not copy report', 'er')
    }
  }

  function handleExport() {
    // Export the week being viewed, not today.
    if (window.__openExport) window.__openExport({ from: weekRange[0], to: weekRange[6] })
    else toast('Export is still loading — try again in a moment', 'inf')
  }

  return (
    <div>
      <h1 className="sr-only">Weekly Report</h1>
      <div className="card m4" style={{ position: 'sticky', top: 68, zIndex: 'var(--z-sticky)', background: 'var(--sf)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px' }}>
          <button className="ib" onClick={() => goWeek(weekOffset - 1)} aria-label="Previous week">
            <ChevronLeft size={16} />
          </button>
          <button type="button" aria-label={`Week: ${weekLabel}. Choose a different week`}
            style={{ textAlign: 'center', cursor: 'pointer', background: 'none', border: 'none', fontFamily: 'var(--fn)', minHeight: 40, padding: '4px 12px' }} onClick={() => {
            const picker = document.createElement('input')
            picker.type = 'date'
            picker.style.display = 'none'
            document.body.appendChild(picker)
            picker.addEventListener('change', () => {
              if (picker.value) {
                const d = new Date(picker.value + 'T12:00:00')
                const day = d.getDay()
                const diff = d.getDate() - day
                d.setDate(diff)
                const ref = wsFn()
                const diffWeeks = Math.round((d - ref) / (7 * 86400000))
                goWeek(diffWeeks)
              }
              document.body.removeChild(picker)
            })
            picker.click()
          }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--tx)' }}>{weekLabel}</div>
            <div style={{ fontSize: 10, color: 'var(--tx3)', fontFamily: 'var(--mo)', marginTop: 1 }}>
              {isCurrentWeek ? 'This Week' : `${Math.abs(weekOffset)} week${Math.abs(weekOffset) > 1 ? 's' : ''} ${weekOffset < 0 ? 'ago' : 'ahead'}`}
            </div>
          </button>
          <button className="ib" onClick={() => goWeek(weekOffset + 1)} aria-label="Next week">
            <ChevronRight size={16} />
          </button>
        </div>
        {!isCurrentWeek && (
          <div style={{ padding: '0 14px 8px', textAlign: 'center' }}>
            <button className="btn bs bsm" onClick={() => goWeek(0)} style={{ fontSize: 11 }}><Calendar size={11} /> Back to This Week</button>
          </div>
        )}
      </div>

      {loading && !activities.length ? (
        <div className="sg m4" role="status" aria-label="Loading weekly report">
          {[1, 2, 3, 4].map(i => <div key={i} className="skel skel-card" aria-hidden="true" />)}
        </div>
      ) : wa.length === 0 ? (
        <div className="card m4 empty-state">
          <div className="empty-state-title">No logs this week</div>
          <div className="empty-state-text">Log an hour on the Dashboard and your weekly report will appear here.</div>
          <button className="btn bp" onClick={() => navigate('/')}>Go to Dashboard</button>
        </div>
      ) : (<>
      <div key={`stats-${animKey}`} ref={contentRef} className="sg m4" style={{ animation: 'fi .25s ease' }}>
        <div className="sc scb">
          <div className="sl2">Total Logged</div>
          <div className="sv">{H(stats.total)}<span>h</span>{M(stats.total)}<span>m</span></div>
          <div className="su2">{H(stats.work)}h {M(stats.work)}m work · {H(stats.breaks)}h {M(stats.breaks)}m break</div>
        </div>
        <div className="sc scg">
          <div className="sl2">Focus Score</div>
          <div className="sv">{stats.focusScore}<span>%</span></div>
          <div className="su2">work vs total</div>
        </div>
        <div className="sc" style={{ '--ac': 'var(--bl)' }}>
          <div className="sl2">Avg / Day</div>
          <div className="sv">{H(Math.round(stats.total / Math.max(1, stats.activeDays)))}<span>h</span>{M(Math.round(stats.total / Math.max(1, stats.activeDays)))}<span>m</span></div>
          <div className="su2">across active days</div>
        </div>
        <div className="sc scgr">
          <div className="sl2">Days Active</div>
          <div className="sv">{stats.activeDays}<span> / {stats.workingDayCount}</span></div>
          <div className="su2">{wa.length} total activities</div>
        </div>
      </div>

        <div className="card m4">
          <div className="ch"><div className="ct">Daily Hours</div></div>
          <div style={{ padding: '16px 18px' }} aria-label={`Bar chart: Daily hours for ${workingDayLabels.join(', ')}`}>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 80 }}>
              {workingDaysInWeek.map((d, i) => {
                const pct = stats.maxDay > 0 ? Math.round((stats.dayMins[i] / stats.maxDay) * 100) || 0 : 0
                const isT = d === getToday()
                return (
                  <div key={d} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                    <div style={{ fontSize: 10.5, fontFamily: 'var(--mo)', color: 'var(--tx2)', whiteSpace: 'nowrap' }}>
                      {stats.dayMins[i] > 0 ? `${H(stats.dayMins[i])}h${M(stats.dayMins[i]) ? String(M(stats.dayMins[i])).padStart(2, '0') : ''}` : '0'}
                    </div>
                    <div style={{
                      width: '100%', background: isT ? 'var(--ac)' : 'var(--bd2)',
                      borderRadius: '4px 4px 0 0', height: `${Math.max(3, pct)}%`,
                      minHeight: 3, transition: 'height .5s ease',
                    }} title={`${workingDayLabels[i]}: ${H(stats.dayMins[i])}h ${M(stats.dayMins[i])}m`} />
                    <div style={{
                      fontSize: 10.5, color: isT ? 'var(--ac)' : 'var(--tx3)',
                      fontWeight: isT ? 700 : 400,
                    }}>{workingDayLabels[i]}</div>
                  </div>
                )
              })}
            </div>
            <div style={{ marginTop: 10, fontSize: 11, color: 'var(--tx2)', fontFamily: 'var(--mo)', textAlign: 'center' }}>
              {workingDaysInWeek.map((d, i) => `${workingDayLabels[i]} ${H(stats.dayMins[i])}h${M(stats.dayMins[i]) ? String(M(stats.dayMins[i])).padStart(2, '0') + 'm' : ''}`).join(' · ')}
            </div>
          </div>
        </div>

      <button type="button" className="details-toggle" aria-expanded={showDetail}
        onClick={() => setShowDetail(v => !v)} style={{ marginBottom: 12 }}>
        More detail
        <ChevronDown size={14} style={{ transform: showDetail ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      {showDetail && (<>
      <div key={`stats2-${animKey}`} className="sg m4" style={{ animation: 'fi .3s ease' }}>
                <div className="sc" style={{ '--ac': 'var(--pu)' }}>
          <div className="sl2">Most Active</div>
          <div className="sv" style={{ fontSize: 18 }}>
            {stats.maxDayIdx >= 0 ? workingDayLabels[stats.maxDayIdx] : '–'}
          </div>
          <div className="su2">{H(stats.maxDay)}h {M(stats.maxDay)}m</div>
        </div>
        <div className="sc" style={{ '--ac': 'var(--or)' }}>
          <div className="sl2">Least Active</div>
          <div className="sv" style={{ fontSize: 18 }}>
            {stats.minDayIdx >= 0 ? workingDayLabels[stats.minDayIdx] : '–'}
          </div>
          <div className="su2">{H(stats.minDay)}h {M(stats.minDay)}m</div>
        </div>
        <div className="sc scp">
          <div className="sl2">Activities</div>
          <div className="sv">{wa.length}<span> total</span></div>
          <div className="su2">
            {stats.mostFreq ? `Most: ${esc(stats.mostFreq[0])}` : 'No data yet'}
          </div>
        </div>
      </div>

        <div className="card m4">
          <div className="ch"><div className="ct">Work vs Break</div></div>
          <div style={{ padding: '18px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
            <div role="img" aria-label={`Donut chart: Work ${stats.focusScore}%, Break ${100 - stats.focusScore}%`} style={{
              width: 90, height: 90, borderRadius: '50%',
              background: stats.total > 0
                ? `conic-gradient(var(--ac) 0% ${stats.focusScore}%, var(--or) ${stats.focusScore}% 100%)`
                : 'var(--bd)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              position: 'relative', flexShrink: 0,
            }}>
              <div style={{
                width: 60, height: 60, borderRadius: '50%', background: 'var(--sf)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                flexDirection: 'column',
              }}>
                <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--tx)', fontFamily: 'var(--mo)' }}>{stats.focusScore}%</span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 16, fontSize: 11.5, fontFamily: 'var(--mo)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--ac)' }} /> Work {H(stats.work)}h {M(stats.work)}m</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--or)' }} /> Break {H(stats.breaks)}h {M(stats.breaks)}m</span>
            </div>
          </div>
        </div>


      <div className="card m4">
        <div className="ch"><div className="ct">Weekly Summary</div></div>
        <div style={{ padding: '4px 18px' }}>
          <div className="cat-row">
            <div style={{ flex: 1, fontSize: 12, color: 'var(--tx2)' }}>Work Sessions</div>
            <div style={{ fontFamily: 'var(--mo)', fontSize: 13, color: 'var(--tx)', fontWeight: 600 }}>{stats.workSessions}</div>
          </div>
          <div className="cat-row">
            <div style={{ flex: 1, fontSize: 12, color: 'var(--tx2)' }}>Break Sessions</div>
            <div style={{ fontFamily: 'var(--mo)', fontSize: 13, color: 'var(--tx)', fontWeight: 600 }}>{stats.breakSessions}</div>
          </div>
          <div className="cat-row">
            <div style={{ flex: 1, fontSize: 12, color: 'var(--tx2)' }}>Scheduled Break Time</div>
            <div style={{ fontFamily: 'var(--mo)', fontSize: 13, color: 'var(--or)', fontWeight: 600 }}>{H(stats.schedMins)}h {M(stats.schedMins)}m</div>
          </div>
          <div className="cat-row">
            <div style={{ flex: 1, fontSize: 12, color: 'var(--tx2)' }}>Logged Break Time</div>
            <div style={{ fontFamily: 'var(--mo)', fontSize: 13, color: 'var(--tx)' }}>{H(stats.loggedBreaks)}h {M(stats.loggedBreaks)}m</div>
          </div>
          <div className="cat-row">
            <div style={{ flex: 1, fontSize: 12, color: 'var(--tx2)' }}>Longest Work Session</div>
            <div style={{ fontFamily: 'var(--mo)', fontSize: 13, color: 'var(--tx)' }}>{H(stats.longestWork)}h {M(stats.longestWork)}m</div>
          </div>
          <div className="cat-row">
            <div style={{ flex: 1, fontSize: 12, color: 'var(--tx2)' }}>Longest Break</div>
            <div style={{ fontFamily: 'var(--mo)', fontSize: 13, color: 'var(--tx)' }}>{H(stats.longestBreak)}h {M(stats.longestBreak)}m</div>
          </div>
          <div className="cat-row" style={{ borderBottom: 'none' }}>
            <div style={{ flex: 1, fontSize: 12, color: 'var(--tx2)' }}>
              {stats.mostFreq ? 'Most Frequent Task' : 'Most Frequent'}
            </div>
            <div style={{ fontFamily: 'var(--mo)', fontSize: 13, color: 'var(--ac)', fontWeight: 600, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'right' }}>
              {stats.mostFreq ? `${esc(stats.mostFreq[0])} (${stats.mostFreq[1]}\u00d7)` : 'No data'}
            </div>
          </div>
        </div>
      </div>

      <div className="card m4">
        <div className="ch"><div className="ct">Activity Categories</div></div>
        <div style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {Object.entries(catMap).sort((a, b) => b[1] - a[1]).map(([cat, min]) => {
            const c = getCat(cat)
            const col = c.color
            return (
              <div key={cat}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
                  <span style={{ color: 'var(--tx)', fontWeight: 600 }}><CatIcon icon={c.icon} size={12} /> {cat}</span>
                  <span style={{ fontFamily: 'var(--mo)', color: 'var(--tx2)' }}>
                    {H(min)}h {M(min)}m · {stats.total > 0 ? Math.round((min / stats.total) * 100) : 0}%
                  </span>
                </div>
                <div className="pb">
                  <div className="pf" style={{
                    width: `${stats.total > 0 ? Math.round((min / stats.total) * 100) : 0}%`,
                    background: col,
                  }} />
                </div>
              </div>
            )
          })}
          {!Object.keys(catMap).length && <div style={{ color: 'var(--tx3)', fontSize: '12.5px' }}>No data yet</div>}
        </div>
      </div>

      <div className="card m4">
        <div className="ch"><div className="ct">Activity Heatmap</div><div className="cs">Hours x Days</div></div>
        <div style={{ padding: '16px 18px', overflowX: 'auto' }} role="region" aria-label="Activity heatmap: hours by day">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ width: 60 }}></th>
                {weekRange.map(d => (
                  <th key={d} style={{
                    fontSize: '10.5px', color: d === getToday() ? 'var(--ac)' : 'var(--tx3)',
                    fontWeight: d === getToday() ? 700 : 500, paddingBottom: 6, textAlign: 'center',
                  }}>
                    {DAYS[new Date(d + 'T12:00:00').getDay()]}<br />
                    <span style={{ fontSize: 10, fontFamily: 'var(--mo)' }}>{d.slice(5)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slots.map(slot => (
                <tr key={slot}>
                  <td style={{ fontSize: '10.5px', fontFamily: 'var(--mo)', color: 'var(--tx3)', paddingRight: 8, whiteSpace: 'nowrap' }}>
                    {fmt12(slot.split(' - ')[0])}
                  </td>
                  {weekRange.map(d => {
                    const sm = activities.filter(a => a.date === d && a.slot === slot)
                      .reduce((s, a) => s + durationMins(a), 0)
                    const alpha = sm > 0 ? Math.min(0.9, 0.15 + sm / 120 * 0.75) : 0.06
                    return (
                      <td key={d} style={{ padding: 2 }}>
                        <div style={{
                          width: '100%', aspectRatio: 1, borderRadius: 3,
                          background: `color-mix(in srgb, var(--ac) ${Math.round(alpha * 100)}%, transparent)`,
                        }} title={`${d} ${fmtSlot12(slot)}: ${sm}m`} aria-label={`${d} ${fmtSlot12(slot)}: ${sm} minutes`} />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: '10.5px', color: 'var(--tx3)' }}>
            <span>Less</span>
            {[0.06, 0.25, 0.45, 0.65, 0.85].map(a => (
              <div key={a} style={{ width: 12, height: 12, borderRadius: 2, background: `color-mix(in srgb, var(--ac) ${Math.round(a * 100)}%, transparent)` }} aria-hidden="true" />
            ))}
            <span>More</span>
          </div>
        </div>
      </div>

      <div className="card m4">
        <div className="ch"><div className="ct">Top Activities</div><div className="cs">Most frequent</div></div>
        <div style={{ padding: '10px 18px' }}>
          {stats.mostFreq ? (
            Object.entries(
              wa.filter(a => !a.is_break).reduce((acc, a) => {
                acc[a.name] = (acc[a.name] || 0) + 1
                return acc
              }, {})
            ).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([nm, cnt], i) => (
              <div key={nm} className="top-task">
                <div className="top-rank" style={
                  i === 0 ? { background: 'rgba(234,179,8,.18)', color: 'var(--tx)', borderColor: 'rgba(234,179,8,.45)' } :
                  i === 1 ? { background: 'var(--sf2)', color: 'var(--tx2)' } :
                  {}
                }>{i + 1}</div>
                <div style={{ flex: 1, minWidth: 0, fontSize: '12.5px', fontWeight: 600, color: 'var(--tx)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {esc(nm)}
                </div>
                <div style={{ fontSize: 11, fontFamily: 'var(--mo)', color: 'var(--tx2)' }}>{cnt}x</div>
              </div>
            ))
          ) : <div style={{ color: 'var(--tx3)', fontSize: '12.5px', padding: '10px 0' }}>No data yet</div>}
        </div>
      </div>

      </>)}

      <div className="card m4">
        <div className="ch"><div className="ct">Quick Actions</div></div>
        <div style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button className="btn bs bfw" onClick={handleExport} style={{ justifyContent: 'flex-start', gap: 10, padding: '0 16px' }}>
            <Download size={14} aria-hidden="true" /> Export Weekly Report
          </button>
          <button className="btn bs bfw" onClick={handleShare} style={{ justifyContent: 'flex-start', gap: 10, padding: '0 16px' }}>
            <Share2 size={14} aria-hidden="true" /> Share Weekly Report
          </button>
          <button className="btn bs bfw" onClick={() => navigate('/daily')} style={{ justifyContent: 'flex-start', gap: 10, padding: '0 16px' }}>
            <ListChecks size={14} aria-hidden="true" /> View Detailed Logs <ArrowRight size={12} style={{ marginLeft: 'auto' }} />
          </button>
        </div>
      </div>

      </>)}

      {wa.length > 0 && <SummaryCard profile={profile} weekRange={{ start: weekRange[0], end: weekRange[6] }} />}
    </div>
  )
}