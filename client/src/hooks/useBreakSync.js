import { useEffect, useRef, useState } from 'react'
import { supabase } from '../config/supabase'
import { getBreakSlots, getSlots, getToday, getDaySchedule } from '../lib/helpers'

export default function useBreakSync(user, settings, activities, setActivities) {
  const runningRef = useRef(false)
  const pendingRef = useRef(false)
  const [, setTick] = useState(0)

  // Effective schedule for today (per-day override aware: overtime, edited/
  // skipped breaks, late start, holiday/leave/day off).
  const today = getToday()
  const schedule = getDaySchedule(settings, today)
  const { workStart, workEnd, breakSlots, isWorkingDay } = schedule
  const scheduleKey = JSON.stringify({ workStart, workEnd, breakSlots, type: schedule.type })

  useEffect(() => {
    if (!user) return
    if (!setActivities) return
    if (runningRef.current) { pendingRef.current = true; return }
    const slots = isWorkingDay ? getSlots(workStart, workEnd) : []
    const desired = isWorkingDay ? getBreakSlots({ breakSlots }, slots) : []

    const todayBreakRows = activities.filter(
      a => a.is_break && a.user_id === user.id && a.date === today
    )

    // Match desired break minutes per slot against existing rows: add
    // missing, remove stale (incl. all rows on a non-working day), and
    // update duration when a break was shortened/lengthened for today.
    const desiredBySlot = new Map(desired.map(d => [d.slot, d.duration]))
    const seenSlots = new Set()
    const toRemove = []
    const toUpdate = []
    for (const row of todayBreakRows) {
      if (!desiredBySlot.has(row.slot) || seenSlots.has(row.slot)) {
        toRemove.push(row)
        continue
      }
      seenSlots.add(row.slot)
      if ((parseInt(row.duration) || 0) !== desiredBySlot.get(row.slot)) {
        toUpdate.push({ id: row.id, duration: desiredBySlot.get(row.slot) })
      }
    }
    const toAdd = desired.filter(d => !seenSlots.has(d.slot))

    if (!toAdd.length && !toRemove.length && !toUpdate.length) return

    runningRef.current = true
    ;(async () => {
      try {
        if (toRemove.length) {
          const { error } = await supabase
            .from('activities')
            .delete()
            .in('id', toRemove.map(a => a.id))
          if (!error) {
            setActivities(prev => prev.filter(a => !toRemove.some(r => r.id === a.id)))
          }
        }
        for (const u of toUpdate) {
          const { error } = await supabase
            .from('activities')
            .update({ duration: u.duration })
            .eq('id', u.id)
          if (!error) {
            setActivities(prev => prev.map(a => a.id === u.id ? { ...a, duration: u.duration } : a))
          }
        }
        if (toAdd.length) {
          const { data, error } = await supabase.from('activities').insert(
            toAdd.map(d => ({
              user_id: user.id,
              name: 'Break',
              category: 'Break',
              duration: d.duration,
              notes: '',
              date: today,
              slot: d.slot,
              is_break: true,
            }))
          ).select()
          if (!error && data) {
            setActivities(prev => {
              const ids = new Set(prev.map(a => a.id))
              return [...prev, ...data.filter(d => !ids.has(d.id))]
            })
          } else if (error?.code === '23505') {
            // Another tab/device inserted the same scheduled break first
            // (unique index in schema §11). Retry row-by-row, ignoring
            // rows that now exist; realtime refresh will reconcile.
            for (const d of toAdd) {
              const { data: row, error: rowError } = await supabase.from('activities').insert({
                user_id: user.id, name: 'Break', category: 'Break',
                duration: d.duration, notes: '', date: today, slot: d.slot, is_break: true,
              }).select()
              if (!rowError && row?.length) {
                setActivities(prev => prev.some(a => a.id === row[0].id) ? prev : [...prev, row[0]])
              } else if (rowError && rowError.code !== '23505') {
                console.error('break sync insert failed', rowError)
              }
            }
          } else if (error) {
            console.error('break sync insert failed', error)
          }
        }
      } catch (err) {
        console.error('break sync failed', err)
      } finally {
        runningRef.current = false
        if (pendingRef.current) {
          pendingRef.current = false
          setTick(t => t + 1) // schedule changed mid-sync: re-check desired state
        }
      }
    })()
    // scheduleKey captures the effective schedule; breakSlots/workStart/etc.
    // are derived from it.
  }, [user, scheduleKey, activities, setActivities])
}
