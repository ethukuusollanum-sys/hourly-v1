import { useState, useEffect, useMemo, useRef } from 'react'
import { useActivities } from '../context/ActivitiesContext'
import { useToast } from '../context/ToastContext'
import { supabase } from '../config/supabase'
import { useAuth } from '../context/AuthContext'
import { getToday, getSlotDuration, getSuggestedWorkStart, hasOverlapWithBreaks, parseSlot, timeToMin, getDaySchedule, getBreakSlots, durationMins, fmt12, fmtSlot12, validateActivityFields, friendlyDbError, LIMITS } from '../lib/helpers'
import TimePicker from './TimePicker'
import { X, ChevronDown } from 'lucide-react'
import CatIcon from './CatIcon'
import useDialogFocus from '../hooks/useDialogFocus'

export default function ActivityModal({ profile }) {
  const { user } = useAuth()
  const { myActivities: activities, setActivities } = useActivities()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [editId, setEditId] = useState(null)
  const [slot, setSlot] = useState(null)
  const [slotDate, setSlotDate] = useState(null)
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [workStart, setWorkStart] = useState('')
  const [duration, setDuration] = useState('60')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const [blurErrors, setBlurErrors] = useState({})
  const [isDirty, setIsDirty] = useState(false)
  const isDirtyRef = useRef(false)
  const confirmingRef = useRef(false)
  const savingRef = useRef(false) // synchronous double-submit guard (state is async)
  const modalRef = useDialogFocus(open)

  const categories = profile?.categories || []
  // Effective breaks for the date being logged (per-day override aware:
  // a skipped/shortened break frees that time for work logs).
  const daySchedule = getDaySchedule(profile?.settings, slotDate || getToday())
  const breakConfigs = daySchedule.isWorkingDay ? daySchedule.breakSlots : []

  const slotLimit = useMemo(() => {
    if (!slot) return 60
    return getSlotDuration(slot)
  }, [slot])

  const slotLogs = useMemo(() => {
    if (!slot || !slotDate) return []
    return activities.filter(a =>
      a.date === slotDate && a.slot === slot && a.id !== editId && !a.is_break
    )
  }, [slot, slotDate, editId, activities])

  const breakTotal = useMemo(() => {
    if (!slot) return 0
    // getBreakSlots merges overlapping breaks (no double-count).
    return getBreakSlots({ breakSlots: breakConfigs }, [slot])[0]?.duration || 0
  }, [slot, breakConfigs])

  const logTotal = useMemo(() =>
    slotLogs.reduce((s, a) => s + durationMins(a), 0),
    [slotLogs]
  )

  const remaining = useMemo(() =>
    Math.max(0, slotLimit - breakTotal - logTotal),
    [slotLimit, breakTotal, logTotal]
  )

  const durNum = parseInt(duration) || 0
  const workStartMin = workStart ? timeToMin(workStart) : null
  const workEndMin = workStartMin !== null ? workStartMin + durNum : null

  const overlapError = useMemo(() => {
    if (!slot || workStartMin === null || durNum <= 0) return null
    if (hasOverlapWithBreaks(workStartMin, workEndMin, breakConfigs, slot)) {
      return 'Work duration overlaps with scheduled break time. Please choose a time outside the break period.'
    }
    return null
  }, [slot, workStartMin, workEndMin, durNum, breakConfigs])

  const timeFormatValid = workStart ? /^([01]\d|2[0-3]):[0-5]\d$/.test(workStart) : false
  const startBeforeSlot = workStartMin !== null && slot ? timeToMin(parseSlot(slot).start) > workStartMin : false
  const startAfterSlotEnd = workStartMin !== null && slot ? workStartMin >= timeToMin(parseSlot(slot).end) : false
  const endAfterSlot = workEndMin !== null && slot ? workEndMin > timeToMin(parseSlot(slot).end) : false

  const overlapsLog = workStartMin !== null && durNum > 0 && slotLogs.some(a => {
    if (!a.work_start) return false
    const ls = timeToMin(a.work_start)
    return workStartMin < ls + durationMins(a) && workEndMin > ls
  })
  const exceedsRemaining = durNum > remaining
  const isOverLimit = durNum > slotLimit || exceedsRemaining
  const afterThisLog = Math.max(0, remaining - durNum)
  const canSave = name.trim() && durNum > 0 && timeFormatValid && !overlapError && !overlapsLog && !exceedsRemaining && !endAfterSlot && !startBeforeSlot && !startAfterSlotEnd && !(slotDate && slotDate > getToday())

  // Recognition over recall: most recent distinct tasks, tap to reuse.
  const recentTasks = useMemo(() => {
    const seen = new Set()
    const out = []
    const sorted = [...activities].sort((a, b) =>
      String(b.created_at || b.date || '').localeCompare(String(a.created_at || a.date || '')))
    for (const a of sorted) {
      if (a.is_break || !a.name?.trim()) continue
      const key = a.name.trim().toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ name: a.name.trim(), category: a.category })
      if (out.length >= 6) break
    }
    return out
  }, [activities])

  const durationPresets = [15, 30, 45, 60].filter(m => m <= remaining)
  const showFullSlot = remaining > 0 && !durationPresets.includes(remaining)

  const saveReason = saving ? null
    : !name.trim() ? 'Add a task name'
    : durNum <= 0 ? 'Enter a duration'
    : exceedsRemaining ? `Duration exceeds ${remaining}m free`
    : !timeFormatValid ? 'Set a valid start time (HH:MM) in Details'
    : overlapError ? 'Overlaps your scheduled break — adjust start time in Details'
    : overlapsLog ? 'Overlaps another log in this slot — adjust start time in Details'
    : startBeforeSlot || startAfterSlotEnd ? 'Start time is outside this slot — adjust in Details'
    : endAfterSlot ? 'Ends after this slot — shorten duration or adjust start time'
    : slotDate && slotDate > getToday() ? 'Future date logs cannot be added'
    : null

  function validateOnBlur(field) {
    const errs = { ...blurErrors }
    if (field === 'workStart') {
      if (workStart && !timeFormatValid) errs.workStart = 'Use a valid time (e.g. 9:30 AM)'
      else if (startAfterSlotEnd) errs.workStart = 'Start time is outside this slot'
      else if (overlapError) errs.workStart = overlapError
      else delete errs.workStart
    }
    if (field === 'duration') {
      if (durNum <= 0) errs.duration = 'Duration must be greater than 0'
      else if (exceedsRemaining) errs.duration = 'Duration exceeds available time in this slot'
      else if (endAfterSlot) errs.duration = 'Work end time exceeds slot boundary'
      else delete errs.duration
    }
    setBlurErrors(errs)
  }

  function openModal(slotVal, editData = null, selectedDate = null) {
    setSlot(slotVal)
    const limit = getSlotDuration(slotVal)
    const today = getToday()
    const targetDate = editData?.date || selectedDate || today
    const targetSchedule = getDaySchedule(profile?.settings, targetDate)
    const dayBreaks = targetSchedule.isWorkingDay ? targetSchedule.breakSlots : []
    const existLogs = activities.filter(a =>
      a.date === targetDate && a.slot === slotVal && !a.is_break && a.id !== editData?.id
    )
    if (editData) {
      setEditId(editData.id)
      setName(editData.name)
      setCategory(editData.category || (categories[0]?.id || 'Work'))
      setWorkStart(editData.work_start || getSuggestedWorkStart(slotVal, dayBreaks, existLogs, 1) || parseSlot(slotVal).start)
      setDuration(String(editData.duration || limit))
      setNotes(editData.notes || '')
      setSlotDate(editData.date)
    } else {
      const brkMins = getBreakSlots({ breakSlots: dayBreaks }, [slotVal])[0]?.duration || 0
      const logMins = existLogs.reduce((s, a) => s + durationMins(a), 0)
      const used = Math.max(0, limit - brkMins - logMins)
      const suggested = getSuggestedWorkStart(slotVal, dayBreaks, existLogs, 1)
      setEditId(null)
      setName('')
      setCategory(categories[0]?.id || 'Work')
      setWorkStart(suggested || parseSlot(slotVal).start)
      setDuration(String(Math.max(1, Math.min(60, used))))
      setNotes('')
      setSlotDate(targetDate)
    }
    setShowDetails(!!editData && !!(editData.notes || editData.work_start))
    setBlurErrors({})
    setIsDirty(false)
    setOpen(true)
  }

  function closeModal() {
    setOpen(false)
    setEditId(null)
    setSlot(null)
    setBlurErrors({})
  }

  useEffect(() => {
    isDirtyRef.current = isDirty
  })

  async function handleClose() {
    if (confirmingRef.current) return
    if (isDirtyRef.current) {
      confirmingRef.current = true
      const confirmed = await window.__confirm(
        'You have unsaved changes. Are you sure you want to close this form?',
        'Discard Changes?',
        'Discard Changes',
        'danger',
        'Continue Editing'
      )
      confirmingRef.current = false
      if (!confirmed) return
    }
    closeModal()
  }

  function isMissingWorkStart(err) {
    return /work_start/.test(`${err?.message || ''} ${err?.details || ''} ${err?.hint || ''}`)
  }

  async function save() {
    if (savingRef.current) return
    const fieldError = validateActivityFields({ name, notes, category })
    if (fieldError) { toast(fieldError, 'er'); return }
    const dur = parseInt(duration) || 0
    if (dur <= 0) { toast('Duration must be greater than 0', 'er'); return }
    if (!workStart.trim()) { toast('Work start time is required', 'er'); return }
    if (overlapError) { toast(overlapError, 'er'); return }
    if (overlapsLog) { toast('Overlaps another log in this slot', 'er'); return }
    if (startBeforeSlot || startAfterSlotEnd || endAfterSlot) { toast('Log must fit inside this slot', 'er'); return }
    if (dur > remaining) { toast('Duration exceeds available time in this slot', 'er'); return }
    if (!slotDate) { toast('Date is required', 'er'); return }
    if (slotDate > getToday()) { toast('Future date logs cannot be added', 'er'); return }
    savingRef.current = true
    setSaving(true)

    try {
      if (editId) {
        // No client-supplied timestamps: DB defaults/triggers own them.
        const payload = { name: name.trim(), category, duration: dur, notes: notes.trim(), work_start: workStart, slot, date: slotDate }
        let { data: rows, error } = await supabase.from('activities').update(payload).eq('id', editId).eq('user_id', user.id).select('id')
        if (error && isMissingWorkStart(error)) {
          // Live DB may not have the work_start column yet (schema.sql
          // migration not run) — save without it rather than failing.
          const { work_start: _ws, ...rest } = payload
          ;({ data: rows, error } = await supabase.from('activities').update(rest).eq('id', editId).eq('user_id', user.id).select('id'))
        }
        if (error) throw error
        if (!rows?.length) throw new Error('This log no longer exists — refresh and try again.')
        setActivities(prev => prev.map(a => a.id === editId ? { ...a, name: name.trim(), category, duration: dur, notes: notes.trim(), work_start: workStart, slot: slot } : a))
        toast('Updated', 'ok')
      } else {
          const payload = {
            user_id: user.id,
            name: name.trim(),
            category,
            duration: dur,
            notes: notes.trim(),
            work_start: workStart,
            date: slotDate,
            slot,
          }
          let { data, error } = await supabase.from('activities').insert(payload).select().single()
          if (error && isMissingWorkStart(error)) {
            const { work_start: _ws, ...rest } = payload
            ;({ data, error } = await supabase.from('activities').insert(rest).select().single())
          }
        if (error) throw error
        setActivities(prev => prev.some(a => a.id === data.id) ? prev : [...prev, data])
        toast('Logged', 'ok')
      }
      closeModal()
    } catch (err) {
      toast(`Save failed: ${friendlyDbError(err)}`, 'er')
      console.error(err)
    }
    savingRef.current = false
    setSaving(false)
  }

  async function delActivity(id, activityName) {
    const confirmed = await window.__confirm(`Delete "${activityName || name}"?`, 'Delete Activity')
    if (!confirmed) return
    const { data: rows, error } = await supabase.from('activities').delete().eq('id', id).eq('user_id', user.id).select('id')
    if (!error && rows?.length) {
      setActivities(prev => prev.filter(a => a.id !== id))
      toast('Deleted', 'inf')
    } else {
      toast('Could not delete. Check your connection.', 'er')
    }
  }

  useEffect(() => {
    window.__activityModal = { open: openModal, close: closeModal, del: delActivity }
    return () => { delete window.__activityModal }
  }, [categories, activities])

  useEffect(() => {
    if (!open) { document.body.style.overflow = ''; return }
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [open])

  useEffect(() => {
    if (!open) return
    function handleKey(e) {
      if (e.key === 'Escape' && !confirmingRef.current) {
        if (isDirtyRef.current) {
          confirmingRef.current = true
          window.__confirm(
            'You have unsaved changes. Are you sure you want to close this form?',
            'Discard Changes?',
            'Discard Changes',
            'danger',
            'Continue Editing'
          ).then(confirmed => {
            confirmingRef.current = false
            if (confirmed) closeModal()
          })
        } else {
          closeModal()
        }
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open])

  if (!open) return null

  return (
    <div className="ov">
      <div className="modal" ref={modalRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={editId ? 'Edit Task' : 'Log Task'} onClick={e => e.stopPropagation()}>
        <div className="mh">
          <div>
            <h2 className="mt2">{editId ? 'Edit Task' : 'Log Task'}</h2>
            <div className="ms">{slotDate || '–'} · {slot ? fmtSlot12(slot) : '–'}</div>
          </div>
          <button className="ib" onClick={handleClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>
        <div className="mb2">
          <div style={{ fontSize: 12, fontFamily: 'var(--mo)', color: remaining <= 0 ? 'var(--red)' : 'var(--tx2)' }}>
            {remaining > 0 ? `${remaining}m free in this slot` : 'This slot is full'}
            {durNum > 0 && !exceedsRemaining && !endAfterSlot && remaining > 0 && (
              <span style={{ color: 'var(--tx3)' }}> · after this log: {afterThisLog}m free</span>
            )}
          </div>
          <div className="fd">
            <label htmlFor="am-name">What did you work on?</label>
            {!editId && recentTasks.length > 0 && (
              <div className="cg" style={{ gap: 6, marginBottom: 2 }}>
                {recentTasks.map(t => (
                  <button
                    key={t.name.toLowerCase()}
                    type="button"
                    className={`chip chip-lg${name.trim().toLowerCase() === t.name.toLowerCase() ? ' on' : ''}`}
                    aria-pressed={name.trim().toLowerCase() === t.name.toLowerCase()}
                    onClick={() => { setName(t.name); if (t.category) setCategory(t.category); setIsDirty(true) }}
                  >
                    {t.name}
                  </button>
                ))}
              </div>
            )}
            <input
              id="am-name"
              type="text"
              placeholder="Code review, Bug fix, Client call…"
              maxLength={80}
              value={name}
              onChange={e => { setName(e.target.value); setIsDirty(true) }}
              onKeyDown={e => { if (e.key === 'Enter' && canSave) save() }}
              autoFocus
            />
          </div>
          <div className="fd">
            <label id="am-category-label">Category</label>
            <div className="cg" style={{ gap: 4 }} role="group" aria-labelledby="am-category-label">
              {categories.map(cat => (
                <button
                  key={cat.id}
                  className={`chip${category === cat.id ? ' on' : ''}`}
                  aria-pressed={category === cat.id}
                  onClick={() => { setCategory(cat.id); setIsDirty(true) }}
                >
                  <CatIcon icon={cat.icon} size={11} /> {cat.name}
                </button>
              ))}
            </div>
          </div>
          <div className="fd">
            <label htmlFor="am-duration">Duration</label>
            <div className="cg" style={{ gap: 6 }}>
              {durationPresets.map(m => (
                <button
                  key={m}
                  type="button"
                  className={`chip chip-lg${durNum === m ? ' on' : ''}`}
                  aria-pressed={durNum === m}
                  onClick={() => { setDuration(String(m)); setIsDirty(true) }}
                >
                  {m}m
                </button>
              ))}
              {showFullSlot && (
                <button
                  type="button"
                  className={`chip chip-lg${durNum === remaining ? ' on' : ''}`}
                  aria-pressed={durNum === remaining}
                  onClick={() => { setDuration(String(remaining)); setIsDirty(true) }}
                >
                  Full slot ({remaining}m)
                </button>
              )}
              <input
                id="am-duration"
                type="text"
                inputMode="numeric"
                value={duration}
                onChange={e => { setDuration(e.target.value); setIsDirty(true) }}
                onBlur={() => validateOnBlur('duration')}
                onKeyDown={e => { if (e.key === 'Enter' && canSave) save() }}
                maxLength={3}
                aria-invalid={!!(blurErrors.duration || exceedsRemaining || endAfterSlot)}
                aria-describedby={blurErrors.duration ? 'am-duration-error' : undefined}
                style={{ width: 72 }}
              />
              <span style={{ alignSelf: 'center', fontSize: 12, color: 'var(--tx3)' }}>min</span>
            </div>
            {blurErrors.duration && durNum > 0 && (
              <div className="errmsg" role="alert" id="am-duration-error">{blurErrors.duration}</div>
            )}
          </div>
          <button
            type="button"
            className="details-toggle"
            aria-expanded={showDetails}
            onClick={() => setShowDetails(v => !v)}
          >
            Details
            <ChevronDown size={14} style={{ transform: showDetails ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
          </button>
          {showDetails && (
            <>
              <div className="tc2">
                <div className="fd">
                  <label htmlFor="am-start">Start Time</label>
                  <div className="iw">
                    <TimePicker
                      id="am-start"
                      value={workStart}
                      onChange={v => { setWorkStart(v); setIsDirty(true) }}
                    />
                  </div>
                  {blurErrors.workStart && <div className="errmsg" role="alert">{blurErrors.workStart}</div>}
                  {overlapError && !blurErrors.workStart && <div className="errmsg" role="alert">{overlapError}</div>}
                  {!blurErrors.workStart && startAfterSlotEnd && <div className="errmsg" role="alert">Start time is outside this slot</div>}
                  {!blurErrors.workStart && workStart && !timeFormatValid && <div className="errmsg" role="alert">Use a valid time (e.g. 9:30 AM)</div>}
                </div>
                <div className="fd">
                  <label htmlFor="am-end">End Time</label>
                  <div className="iw">
                    <input
                      id="am-end"
                      type="text"
                      placeholder="--:--"
                      value={workStart && durNum > 0 ? fmt12(workStartMin + durNum) : '–'}
                      readOnly
                      disabled
                      style={{ opacity: 0.6, cursor: 'default' }}
                    />
                  </div>
                </div>
              </div>
              <div className="fd">
                <label htmlFor="am-notes">Notes <span style={{ color: 'var(--tx3)' }}>(optional)</span></label>
                <textarea
                  id="am-notes"
                  maxLength={LIMITS.activityNotes}
                  value={notes}
                  onChange={e => { setNotes(e.target.value); setIsDirty(true) }}
                  onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canSave) save() }}
                  placeholder="Context, outcome, blockers…"
                />
              </div>
            </>
          )}
        </div>
        <div className="mf">
          {saveReason && (
            <span role="alert" style={{ marginRight: 'auto', fontSize: 12, color: 'var(--tx2)' }}>{saveReason}</span>
          )}
          <button className="btn bg2 bsm" onClick={handleClose}>Cancel</button>
          <button className="btn bp bsm" onClick={save} disabled={saving || !canSave}>
            {saving ? 'Saving…' : 'Save Log'}
          </button>
        </div>
      </div>
    </div>
  )
}