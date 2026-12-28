import { useState, useEffect } from 'react'
import useDialogFocus from '../hooks/useDialogFocus'
import { useActivities } from '../context/ActivitiesContext'
import { useToast } from '../context/ToastContext'
import { formatDate, getSlots, H, M, ROW_COLORS, sortByCreatedAsc, getToday, localDateString, durationMins, parseSlot, timeToMin, fmtSlot12, DAYS, enumerateDates, reportBreakRows, reportDaySummary, categoryName } from '../lib/helpers'
import { X, Download, Calendar } from 'lucide-react'
import CatIcon from './CatIcon'

export default function ExportModal({ profile }) {
  const { myActivities: activities } = useActivities()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [period, setPeriod] = useState('today')
  const [fmt, setFmt] = useState('per-day')
  const [includeDur, setIncludeDur] = useState(true)
  const [catFilter, setCatFilter] = useState(new Set())
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [loading, setLoading] = useState(false)

  const categories = profile?.categories || []
  const modalRef = useDialogFocus(open, () => setOpen(false))

  function openModal(opts) {
    // Include categories present on logs but since deleted, else those
    // logs can never be exported.
    setCatFilter(new Set(['Break', ...categories.map(c => c.id), ...activities.map(a => a.category)]))
    if (opts?.from && opts?.to) {
      setPeriod('custom')
      setFromDate(opts.from)
      setToDate(opts.to)
    } else {
      setPeriod('today')
    }
    setFmt('per-day')
    setIncludeDur(true)
    setOpen(true)
  }

  function getDateRange() {
    const now = new Date()
    let from, to
    const today = getToday()

    switch (period) {
      case 'today': from = to = today; break
      case 'yesterday': {
        const d = new Date(now); d.setDate(d.getDate() - 1)
        from = to = localDateString(d); break
      }
      case 'week': {
        const d = new Date(now); d.setDate(d.getDate() - d.getDay())
        from = localDateString(d); to = today; break
      }
      case 'lastweek': {
        const d = new Date(now); d.setDate(d.getDate() - d.getDay() - 7)
        const e = new Date(d); e.setDate(e.getDate() + 6)
        from = localDateString(d); to = localDateString(e); break
      }
      case 'month': {
        from = localDateString(new Date(now.getFullYear(), now.getMonth(), 1))
        to = today; break
      }
      case 'lastmonth': {
        const f = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        const t = new Date(now.getFullYear(), now.getMonth(), 0)
        from = localDateString(f); to = localDateString(t); break
      }
      case 'all': from = '2000-01-01'; to = '2099-12-31'; break
      default:
        from = fromDate || today; to = toDate || today
        if (from > to) [from, to] = [to, from]
        break
    }
    return { from, to }
  }

  const settings = profile?.settings || {}

  // One model for the modal totals and the workbook, so what the user
  // sees is what exports. Dates cover the whole range (bounded), not
  // just days with logs — otherwise holiday/leave/day-off and scheduled
  // breaks on unopened days never appear in the report.
  function getReportModel() {
    const { from, to } = getDateRange()
    const today = getToday()
    const inRange = activities.filter(a => a.date >= from && a.date <= to)
    const filteredActs = inRange.filter(a => catFilter.has(a.category)).sort(sortByCreatedAsc)
    let dates = enumerateDates(from, to)
    if (!dates.length) {
      // 'All time' / ranges over a year: activity dates + marked day types.
      dates = [...new Set([
        ...inRange.map(a => a.date),
        ...Object.keys(settings.dayOverrides || {}).filter(d => d >= from && d <= to),
      ])].sort()
    }
    const group = list => {
      const m = new Map()
      for (const a of list) { if (!m.has(a.date)) m.set(a.date, []); m.get(a.date).push(a) }
      return m
    }
    const allByDate = group(inRange)
    const filteredByDate = group(filteredActs)
    const days = dates.map(date => {
      const acts = filteredByDate.get(date) || []
      // Scheduled breaks not already logged, captured for past/today
      // working days only (future breaks haven't happened yet). Coverage
      // is computed against ALL activities that day, not the filtered
      // subset, so filtering categories can't resurrect a worked-through
      // break.
      const synth = catFilter.has('Break') && date <= today
        ? reportBreakRows(settings, date, allByDate.get(date) || [], categories)
        : []
      const summary = reportDaySummary(settings, date, acts, categories, synth)
      return { date, acts, synth, summary }
    })
    const totals = {
      work: days.reduce((s, d) => s + d.summary.workMins, 0),
      breaks: days.reduce((s, d) => s + d.summary.breakMins, 0),
      overtime: days.reduce((s, d) => s + d.summary.overtimeMins, 0),
      workingDays: days.filter(d => d.summary.type === 'work').length,
      holidays: days.filter(d => d.summary.type === 'holiday').length,
      leave: days.filter(d => d.summary.type === 'leave').length,
      dayOffs: days.filter(d => d.summary.type === 'dayoff').length,
      synthRows: days.reduce((s, d) => s + d.synth.length, 0),
    }
    totals.tracked = totals.work + totals.breaks
    const catMap = {}
    filteredActs.forEach(a => { const n = categoryName(categories, a.category); catMap[n] = (catMap[n] || 0) + durationMins(a) })
    const synthMins = days.reduce((s, d) => s + d.summary.scheduledBreakMins, 0)
    if (synthMins > 0) catMap.Break = (catMap.Break || 0) + synthMins
    const reportable = filteredActs.length > 0 ||
      days.some(d => !d.summary.isWorkingDay || d.synth.length > 0)
    return { from, to, dates, days, filtered: filteredActs, totals, catMap, reportable }
  }

  function toggleCat(catId) {
    const next = new Set(catFilter)
    if (next.has(catId)) next.delete(catId)
    else next.add(catId)
    setCatFilter(next)
  }

  const model = getReportModel()
  const filtered = model.filtered
  const { from, to } = model

  async function runExport() {
    const m = getReportModel()
    if (!m.reportable) { toast('Nothing to export in selected range', 'inf'); return }
    setLoading(true)

    try {
      const ExcelJS = await import('exceljs')
      const wb = new ExcelJS.Workbook()
      wb.creator = 'Hourly Tracker'
      wb.created = new Date()

      const hasDur = includeDur
      const hdrFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }
      const hdrFont = { name: 'Calibri', bold: true, size: 12, color: { argb: 'FFFFFFFF' } }
      const titleFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EEF7' } }
      const bd = { style: 'thin', color: { argb: 'FFD0D0D0' } }
      const allBd = { top: bd, left: bd, bottom: bd, right: bd }
      const durText = min => `${H(min)}h ${M(min)}m`

      function stHdr(ws, cols, rowIdx = 1) {
        const row = ws.getRow(rowIdx)
        cols.forEach((c, i) => {
          const cell = row.getCell(i + 1)
          cell.value = c.header
          cell.fill = hdrFill
          cell.font = hdrFont
          cell.border = allBd
        })
        row.height = 22
      }

      function mergedRow(ws, rn, colCount, text, { bold = false, size = 11, italic = false } = {}) {
        const row = ws.getRow(rn)
        row.getCell(1).value = text
        row.getCell(1).font = { name: 'Calibri', bold, italic, size, color: { argb: 'FF1E3A8A' } }
        row.getCell(1).alignment = { vertical: 'middle' }
        for (let i = 1; i <= colCount; i++) {
          const c = row.getCell(i)
          c.fill = titleFill
          c.border = allBd
        }
        if (colCount > 1) ws.mergeCells(rn, 1, rn, colCount)
        row.height = 20
        return rn + 1
      }

      // Logged activities + synthesized scheduled-break rows, as one list.
      function dayExportActs(day) {
        return [...day.acts, ...day.synth.map(r => ({
          name: 'Break (scheduled)', category: 'Break', duration: r.duration,
          notes: 'Scheduled break', slot: `${r.start} - ${r.end}`, created_at: '',
        }))]
      }

      function writeSlotRows(ws, day, rn, includeDate) {
        const dayActs = dayExportActs(day)
        const slots = [...new Set([
          ...getSlots(settings.workStart || '09:00', settings.workEnd || '18:00'),
          ...dayActs.map(a => a.slot).filter(Boolean),
        ])].sort((a, b) => timeToMin(parseSlot(a).start) - timeToMin(parseSlot(b).start))
        slots.forEach((slot, si) => {
          const sa = dayActs.filter(a => a.slot === slot).sort(sortByCreatedAsc)
          if (!sa.length) return
          const rf = { type: 'pattern', pattern: 'solid', fgColor: { argb: ROW_COLORS[si % ROW_COLORS.length] } }
          const style = (row, height, valign = 'middle') => {
            row.eachCell(c => { c.fill = rf; c.border = allBd; c.font = { name: 'Calibri', size: 10 }; c.alignment = { vertical: valign, wrapText: true } })
            row.height = height
          }
          if (hasDur) {
            sa.forEach(act => {
              const row = ws.getRow(rn++)
              if (includeDate) row.getCell('date').value = day.date
              row.getCell('slot').value = fmtSlot12(slot)
              row.getCell('tasks').value = act.name
              row.getCell('cat').value = categoryName(categories, act.category)
              row.getCell('dur').value = durationMins(act)
              row.getCell('notes').value = act.notes || ''
              style(row, 16)
            })
          } else {
            const row = ws.getRow(rn++)
            if (includeDate) row.getCell('date').value = day.date
            row.getCell('slot').value = fmtSlot12(slot)
            row.getCell('tasks').value = sa.map((a, i) => `${i + 1}. ${a.name}${a.notes ? ` (${a.notes})` : ''}`).join('\n')
            row.getCell('cat').value = [...new Set(sa.map(a => categoryName(categories, a.category)))].join(', ')
            row.getCell('notes').value = ''
            style(row, Math.max(18, sa.length * 15), 'top')
          }
        })
        return rn
      }

      const dayTitle = day => {
        const s = day.summary
        const base = `${formatDate(day.date)} — ${s.label}`
        return s.isWorkingDay ? `${base} · Work ${durText(s.workMins)} · Break ${durText(s.breakMins)}` : base
      }
      const dayNote = day => {
        const s = day.summary
        if (!s.isWorkingDay) return `${s.label} — no work tracked`
        if (!day.acts.length && !day.synth.length) return 'No activities logged'
        return null
      }

      // ── Summary FIRST ──────────────────────────────────────────────
      const sw = wb.addWorksheet('Summary')
      sw.columns = [
        { key: 'a', width: 26 }, { key: 'b', width: 18 }, { key: 'c', width: 18 },
        { key: 'd', width: 14 }, { key: 'e', width: 14 }, { key: 'f', width: 14 },
      ]
      sw.views = [{ state: 'frozen', ySplit: 1 }]
      let rn = mergedRow(sw, 1, 6, 'Hourly Tracker — Report Summary', { bold: true, size: 14 })
      const t = m.totals
      const focusPct = t.tracked > 0 ? Math.round((t.work / t.tracked) * 100) : 0
      const avgWork = t.workingDays > 0 ? Math.round(t.work / t.workingDays) : 0
      const summaryRows = [
        ['Period', m.from === m.to ? formatDate(m.from) : `${formatDate(m.from)} → ${formatDate(m.to)}`],
        ['Generated', new Date().toLocaleString()],
        ['', ''],
        ['Working days', t.workingDays],
        ['Holiday', t.holidays],
        ['Leave', t.leave],
        ['Day off', t.dayOffs],
        ['Total work', durText(t.work)],
        ['Total break (incl. scheduled)', durText(t.breaks)],
        ['Total tracked', durText(t.tracked)],
        ['Focus (work share)', `${focusPct}%`],
        ['Avg work / working day', durText(avgWork)],
        ['Overtime scheduled', durText(t.overtime)],
        ['Activities logged', m.filtered.length],
        ['Scheduled break rows added', t.synthRows],
      ]
      for (const [k, v] of summaryRows) {
        const row = sw.getRow(rn++)
        row.getCell(1).value = k
        row.getCell(2).value = v
        row.getCell(1).font = { name: 'Calibri', size: 10, bold: !!k, color: { argb: 'FF374151' } }
        row.getCell(2).font = { name: 'Calibri', size: 10 }
        row.eachCell(c => { c.border = allBd; c.alignment = { vertical: 'middle' } })
        row.height = 16
      }
      rn++
      stHdr(sw, [{ header: 'Category' }, { header: 'Duration' }, { header: 'Share' }], rn++)
      Object.entries(m.catMap).sort((a, b) => b[1] - a[1]).forEach(([cat, min]) => {
        const row = sw.getRow(rn++)
        row.getCell(1).value = cat
        row.getCell(2).value = durText(min)
        const share = row.getCell(3)
        share.value = t.tracked > 0 ? min / t.tracked : 0
        share.numFmt = '0.0%'
        row.eachCell(c => { c.border = allBd; c.font = { name: 'Calibri', size: 10 }; c.alignment = { vertical: 'middle' } })
        row.height = 16
      })
      rn++
      stHdr(sw, [
        { header: 'Date' }, { header: 'Day' }, { header: 'Type' },
        { header: 'Work' }, { header: 'Break' }, { header: 'Activities' },
      ], rn++)
      for (const day of m.days) {
        const s = day.summary
        const row = sw.getRow(rn++)
        row.getCell(1).value = day.date
        row.getCell(2).value = DAYS[new Date(day.date + 'T12:00:00').getDay()]
        row.getCell(3).value = s.label
        row.getCell(4).value = durText(s.workMins)
        row.getCell(5).value = durText(s.breakMins)
        row.getCell(6).value = s.activityCount
        const fill = !s.isWorkingDay
          ? { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } }
          : null
        row.eachCell(c => {
          c.border = allBd
          c.font = { name: 'Calibri', size: 10, bold: !s.isWorkingDay }
          c.alignment = { vertical: 'middle' }
          if (fill) c.fill = fill
        })
        row.height = 16
      }

      // ── Day detail ─────────────────────────────────────────────────
      if (fmt === 'per-day') {
        for (const day of m.days) {
          const ws = wb.addWorksheet(day.date.split('-').reverse().join('-'))
          const cols = hasDur
            ? [{ header: 'Time Slot', key: 'slot', width: 26 }, { header: 'Activity', key: 'tasks', width: 46 }, { header: 'Category', key: 'cat', width: 14 }, { header: 'Duration (min)', key: 'dur', width: 16 }, { header: 'Notes', key: 'notes', width: 36 }]
            : [{ header: 'Time Slot', key: 'slot', width: 26 }, { header: 'Activities', key: 'tasks', width: 46 }, { header: 'Category', key: 'cat', width: 14 }, { header: 'Notes', key: 'notes', width: 36 }]
          ws.columns = cols
          ws.views = [{ state: 'frozen', ySplit: 2 }]
          let drn = mergedRow(ws, 1, cols.length, dayTitle(day), { bold: true })
          stHdr(ws, cols, drn++)
          const note = dayNote(day)
          if (note) drn = mergedRow(ws, drn, cols.length, note, { italic: true })
          writeSlotRows(ws, day, drn, false)
        }
      } else {
        const ws = wb.addWorksheet(`${m.from} to ${m.to}`.slice(0, 31))
        const cols = hasDur
          ? [{ header: 'Date', key: 'date', width: 14 }, { header: 'Time Slot', key: 'slot', width: 26 }, { header: 'Activity', key: 'tasks', width: 44 }, { header: 'Category', key: 'cat', width: 13 }, { header: 'Duration (min)', key: 'dur', width: 16 }, { header: 'Notes', key: 'notes', width: 34 }]
          : [{ header: 'Date', key: 'date', width: 14 }, { header: 'Time Slot', key: 'slot', width: 26 }, { header: 'Activities', key: 'tasks', width: 44 }, { header: 'Category', key: 'cat', width: 13 }, { header: 'Notes', key: 'notes', width: 34 }]
        ws.columns = cols
        ws.views = [{ state: 'frozen', ySplit: 1 }]
        stHdr(ws, cols, 1)
        let drn = 2
        for (const day of m.days) {
          drn = mergedRow(ws, drn, cols.length, dayTitle(day), { bold: true })
          const note = dayNote(day)
          if (note) drn = mergedRow(ws, drn, cols.length, note, { italic: true })
          drn = writeSlotRows(ws, day, drn, true)
        }
      }

      const buf = await wb.xlsx.writeBuffer()
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `HourlyTracker_${m.from}_to_${m.to}.xlsx`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
      toast('Exported!', 'ok')
      setOpen(false)
    } catch (err) {
      toast('Export failed', 'er')
      console.error(err)
    }
    setLoading(false)
  }

  useEffect(() => {
    window.__openExport = openModal
    return () => { delete window.__openExport }
  })

  if (!open) return null

  return (
    <div className="ov" onClick={() => setOpen(false)}>
      <div className="modal modal-lg" ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Export Report" onClick={e => e.stopPropagation()}>
        <div className="mh">
          <div>
            <h2 className="mt2">Export Report</h2>
            <div className="ms">Summary first · holiday/leave/day-off and scheduled breaks included</div>
          </div>
          <button className="ib" onClick={() => setOpen(false)} aria-label="Close">
            <X size={15} />
          </button>
        </div>
        <div className="mb2" style={{ gap: 0 }}>
          <div className="exp-section">
            <div className="exp-stitle">Date Range</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
              {[['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['lastweek', 'Last week'], ['month', 'This month'], ['lastmonth', 'Last month'], ['all', 'All time'], ['custom', 'Custom']].map(([p, label]) => (
                <button
                  type="button"
                  key={p}
                  className={`period-btn${period === p ? ' on' : ''}`}
                  aria-pressed={period === p}
                  onClick={() => setPeriod(p)}
                >{label}</button>
              ))}
            </div>
            {period === 'custom' && (
              <div className="tc2" style={{ marginBottom: 8 }}>
                <div className="fd"><label htmlFor="exp-from">From Date</label><input id="exp-from" type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} /></div>
                <div className="fd"><label htmlFor="exp-to">To Date</label><input id="exp-to" type="date" value={toDate} onChange={e => setToDate(e.target.value)} /></div>
              </div>
            )}
            <div style={{ fontSize: 12, color: 'var(--ac)', marginTop: 8, fontFamily: 'var(--mo)', display: 'flex', alignItems: 'center', gap: 4 }}>
              <Calendar size={12} /> {from === to ? formatDate(from) : `${formatDate(from)} \u2192 ${formatDate(to)}`}
            </div>
          </div>
          <div className="exp-section">
            <div className="exp-stitle">Filter by Category</div>
            <div className="cg" style={{ gap: 5 }}>
              {categories.map(c => (
                <button
                  type="button"
                  key={c.id}
                  className={`chip${catFilter.has(c.id) ? ' on' : ''}`}
                  aria-pressed={catFilter.has(c.id)}
                  onClick={() => toggleCat(c.id)}
                ><CatIcon icon={c.icon} size={11} /> {c.name}</button>
              ))}
            </div>
          </div>
          <div className="exp-section">
            <div className="exp-stitle">Format Options</div>
            <div className="tc2">
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)', marginBottom: 6 }}>Sheet layout</div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <button type="button" className={`period-btn${fmt === 'per-day' ? ' on' : ''}`} aria-pressed={fmt === 'per-day'} onClick={() => setFmt('per-day')}>Per Day (sheets)</button>
                  <button type="button" className={`period-btn${fmt === 'combined' ? ' on' : ''}`} aria-pressed={fmt === 'combined'} onClick={() => setFmt('combined')}>Combined</button>
                </div>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)', marginBottom: 6 }}>Duration column</div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <button type="button" className={`period-btn${includeDur ? ' on' : ''}`} aria-pressed={includeDur} onClick={() => setIncludeDur(true)}>Include</button>
                  <button type="button" className={`period-btn${!includeDur ? ' on' : ''}`} aria-pressed={!includeDur} onClick={() => setIncludeDur(false)}>Exclude</button>
                </div>
              </div>
            </div>
          </div>
          <div className="exp-section" style={{ border: 'none', paddingBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: 12, color: 'var(--tx2)' }}>{filtered.length} activities · Work {H(model.totals.work)}h {M(model.totals.work)}m · Break {H(model.totals.breaks)}h {M(model.totals.breaks)}m (incl. scheduled)</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn bs bsm" onClick={() => setOpen(false)}>Cancel</button>
                <button className="btn bp bsm" onClick={runExport} disabled={loading}>
                  <Download size={13} /> {loading ? 'Exporting…' : 'Export Excel'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}