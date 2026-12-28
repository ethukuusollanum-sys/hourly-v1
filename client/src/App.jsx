import { useEffect, useState, lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { supabase, isSupabaseConfigured } from './config/supabase'
import { DEFAULT_CATEGORIES, applyTheme, loadMode, settingsPatch, applySettingsPatch } from './lib/helpers'
import { isMissingRpcError } from './lib/team'

import AuthPage from './pages/AuthPage'
import OnboardingPage from './pages/OnboardingPage'
import Dashboard from './pages/Dashboard'
// Secondary pages load on demand; Dashboard (landing) stays eager.
const DailyLogs = lazy(() => import('./pages/DailyLogs'))
const TeamView = lazy(() => import('./pages/TeamView'))
const WeeklyReport = lazy(() => import('./pages/WeeklyReport'))
const Settings = lazy(() => import('./pages/Settings'))
import Layout from './components/Layout'
import LoadingScreen from './components/LoadingScreen'
import SplashScreen from './components/SplashScreen'
import { ActivitiesProvider } from './context/ActivitiesContext'

export default function App() {
  const { user, session, loading } = useAuth()
  const [splashDone, setSplashDone] = useState(false)
  const [profile, setProfile] = useState(null)
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileError, setProfileError] = useState(false)
  const [recovery, setRecovery] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [recoveryError, setRecoveryError] = useState('')
  const [recoverySaving, setRecoverySaving] = useState(false)

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  async function saveNewPassword() {
    if (newPassword.length < 8) { setRecoveryError('Password must be at least 8 characters.'); return }
    setRecoverySaving(true)
    setRecoveryError('')
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    setRecoverySaving(false)
    if (error) { setRecoveryError(error.message); return }
    setRecovery(false)
    setNewPassword('')
  }

  useEffect(() => {
    if (!user) {
      setProfile(null)
      setProfileLoading(false)
      return
    }
    loadProfile()
  }, [user])

  async function loadProfile() {
    const uid = user.id
    setProfileLoading(true)
    setProfileError(false)
    let data, error
    try {
      // Hardened schema: own full profile (incl. settings/categories)
      // comes from get_my_profile(); co-members only get display
      // columns. Fall back to the table read before that SQL runs.
      const rpc = await supabase.rpc('get_my_profile')
      if (!rpc.error) {
        data = Array.isArray(rpc.data) ? (rpc.data[0] || null) : rpc.data
        if (!data) error = { code: 'PGRST116' }
      } else if (isMissingRpcError(rpc.error, 'get_my_profile')) {
        ;({ data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', uid)
          .single())
      } else {
        error = rpc.error
      }
    } catch (e) {
      error = e
    }
    if (user.id !== uid) return // account switched while loading
    try {
    if (!error && data) {
      setProfile(data)
      if (data.settings?.theme?.ac && data.settings?.theme?.ac2) {
        applyTheme(data.settings.theme)
      } else {
        try {
          const savedTheme = localStorage.getItem('ht_theme')
          if (savedTheme) applyTheme(JSON.parse(savedTheme))
        } catch { /* corrupted saved theme: ignore */ }
      }
    } else if (error && error.code !== 'PGRST116') {
      // A real load failure (network/RLS) is not a new user: never drop an
      // existing account into onboarding, which would overwrite settings.
      setProfileError(true)
    } else {
      setProfile(null)
    }
    } finally {
      if (user.id === uid) setProfileLoading(false)
    }
  }

  async function fetchOwnProfile() {
    const rpc = await supabase.rpc('get_my_profile')
    if (!rpc.error) return Array.isArray(rpc.data) ? (rpc.data[0] || null) : rpc.data
    if (!isMissingRpcError(rpc.error, 'get_my_profile')) throw rpc.error
    const { data, error } = await supabase
      .from('profiles').select('*').eq('id', user.id).single()
    if (error) throw error
    return data
  }

  async function updateProfile(updates) {
    try {
      const payload = { ...updates }
      let expectedUpdatedAt = profile?.updated_at
      // Settings JSONB clobber guard: apply only keys this screen
      // actually changed onto the freshest settings, so a stale tab
      // cannot wipe newer keys (day overrides, theme, …).
      if (payload.settings) {
        const patch = settingsPatch(profile?.settings, payload.settings)
        if (Object.keys(patch).length === 0) {
          delete payload.settings
        } else {
          const latest = await fetchOwnProfile()
          payload.settings = applySettingsPatch(latest?.settings, patch)
          if (latest?.updated_at) expectedUpdatedAt = latest.updated_at
        }
      }
      // Drop unchanged categories so a settings save can't overwrite a
      // category edit made elsewhere with a stale copy.
      if (payload.categories &&
          JSON.stringify(payload.categories) === JSON.stringify(profile?.categories)) {
        delete payload.categories
      }
      if (Object.keys(payload).length === 0) return { data: profile, error: null }

      let query = supabase.from('profiles').update(payload).eq('id', user.id)
      // Optimistic concurrency when the hardened schema provides
      // updated_at: fail instead of silently overwriting a newer save.
      if (expectedUpdatedAt) query = query.eq('updated_at', expectedUpdatedAt)
      const { data: rows, error } = await query.select('id')
      if (error) return { data: null, error }
      if (!rows?.length) {
        // 0 rows = profile changed elsewhere (or was deleted). Refresh
        // local state and report a retryable conflict, not fake success.
        const fresh = await fetchOwnProfile().catch(() => null)
        if (fresh) setProfile(fresh)
        return { data: null, error: new Error('Your profile changed on another device. Please review and save again.') }
      }
      const data = await fetchOwnProfile()
      if (data) setProfile(data)
      return { data, error: null }
    } catch (error) {
      return { data: null, error }
    }
  }

  if (!isSupabaseConfigured) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
        <h1 style={{ fontSize: 18 }}>App not configured</h1>
        <p style={{ fontSize: 13.5, color: 'var(--tx2)', maxWidth: 380 }}>
          Missing Supabase configuration. Set <code>VITE_SUPABASE_URL</code> and{' '}
          <code>VITE_SUPABASE_ANON_KEY</code> in the deployment environment, then redeploy.
        </p>
      </div>
    )
  }

  if (recovery) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 }}>
        <h1 style={{ fontSize: 18 }}>Set a new password</h1>
        <div className="fd" style={{ width: '100%', maxWidth: 320 }}>
          <label htmlFor="recovery-password">New password</label>
          <input id="recovery-password" type="password" autoComplete="new-password" placeholder="Min 8 characters"
            value={newPassword} onChange={e => setNewPassword(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') saveNewPassword() }} />
        </div>
        {recoveryError && <div className="errmsg" role="alert" style={{ maxWidth: 320 }}>{recoveryError}</div>}
        <button className="btn bp" style={{ minWidth: 200 }} onClick={saveNewPassword} disabled={recoverySaving}>
          {recoverySaving ? 'Saving…' : 'Save new password'}
        </button>
      </div>
    )
  }

  if (!splashDone) return <SplashScreen onFinish={() => setSplashDone(true)} />

  if (loading) return <LoadingScreen />

  if (!session) {
    return <AuthPage />
  }

  if (profileLoading) return <LoadingScreen />

  if (profileError) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
        <h1 style={{ fontSize: 18 }}>Couldn't load your profile</h1>
        <p style={{ fontSize: 13.5, color: 'var(--tx2)', maxWidth: 340 }}>
          Your account and data are safe — this is usually a connection problem. Please try again.
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn bp" onClick={loadProfile}>Retry</button>
          <button className="btn bs" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </div>
    )
  }

  const hasSettings = profile?.settings && Object.keys(profile.settings).length > 0

  if (!hasSettings) {
    return <OnboardingPage profile={profile} onComplete={loadProfile} />
  }

  return (
    <ActivitiesProvider profile={profile}>
      <Layout profile={profile} onProfileUpdate={updateProfile}>
        <Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route path="/" element={<Dashboard profile={profile} onUpdate={updateProfile} />} />
          <Route path="/daily" element={<DailyLogs profile={profile} />} />
          <Route path="/team" element={<TeamView profile={profile} />} />
          <Route path="/weekly" element={<WeeklyReport profile={profile} />} />
          <Route path="/settings" element={<Settings profile={profile} onUpdate={updateProfile} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </Layout>
    </ActivitiesProvider>
  )
}
