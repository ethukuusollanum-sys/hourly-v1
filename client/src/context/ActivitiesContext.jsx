import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../config/supabase'
import { useAuth } from './AuthContext'
import { getTeammateIds } from '../lib/team'

const ActivitiesContext = createContext(null)
const PAGE_SIZE = 1000 // PostgREST default row cap

export function ActivitiesProvider({ children, profile }) {
  const { user } = useAuth()
  const [activities, setActivities] = useState([])
  const [loading, setLoading] = useState(true)
  const refreshSeq = useRef(0)
  const userId = user?.id

  useEffect(() => {
    if (!userId) {
      setActivities([])
      setLoading(false)
      return
    }
    setLoading(true)
    setActivities([]) // never show the previous account's rows while loading

    // Realtime fires per row; a break-sync burst or teammate activity
    // must not trigger a full-history reload per event. Debounce and
    // coalesce into one refresh.
    let debounceTimer = null
    const scheduleRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => { debounceTimer = null; refreshActivities() }, 600)
    }
    const subscription = supabase
      .channel(`activities-${userId}-${profile?.settings?.team || 'solo'}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'activities' },
        scheduleRefresh
        // No server-side filter: RLS already limits events to own +
        // co-member rows, and postgres_changes filters support only a
        // single equality (cannot express "user_id IN teammates").
      )
      .subscribe()

    refreshActivities()

    async function refreshActivities() {
      const seq = ++refreshSeq.current
      // Dual-mode: membership rows if the teams schema is installed,
      // legacy settings.team string matching before that (see lib/team).
      let ids = [userId]
      try {
        ids = await getTeammateIds(supabase, userId, profile?.settings?.team)
      } catch (err) {
        console.error('Failed to resolve teammates; showing own logs only', err)
      }

      // Page through results: a single select silently truncates at the
      // PostgREST 1000-row cap, dropping older history without any error.
      const all = []
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await supabase
          .from('activities')
          .select('id, user_id, name, category, duration, notes, date, slot, is_break, work_start, created_at, updated_at')
          .in('user_id', ids)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1)
        if (error) {
          console.error('Failed to load activities', error)
          break
        }
        all.push(...(data || []))
        if (!data || data.length < PAGE_SIZE) break
      }
      // A slower earlier refresh must not overwrite a newer one.
      if (seq !== refreshSeq.current) return
      setActivities(all)
      setLoading(false)
    }

    return () => {
      refreshSeq.current++
      if (debounceTimer) clearTimeout(debounceTimer)
      supabase.removeChannel(subscription)
    }
  }, [userId, profile?.settings?.team])

  // `activities` includes teammates' logs (for Team View). Personal screens
  // must use `myActivities` so stats/exports never mix in other people's data.
  const myActivities = useMemo(
    () => (user ? activities.filter(a => a.user_id === user.id) : []),
    [activities, user]
  )

  return (
    <ActivitiesContext.Provider value={{ activities, myActivities, loading, setActivities }}>
      {children}
    </ActivitiesContext.Provider>
  )
}

export function useActivities() {
  const ctx = useContext(ActivitiesContext)
  if (!ctx) throw new Error('useActivities must be used within ActivitiesProvider')
  return ctx
}
