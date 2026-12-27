import { useState, useMemo } from 'react'
import { supabase } from '../config/supabase'
import { useToast } from '../context/ToastContext'
import { useAuth } from '../context/AuthContext'
import { DEFAULT_CATEGORIES } from '../lib/helpers'
import { ensurePrivateTeam } from '../lib/team'
import TimePicker from '../components/TimePicker'
import { X, ChevronDown } from 'lucide-react'

export default function OnboardingPage({ profile, onComplete }) {
  const { user } = useAuth()
  const { toast } = useToast()
  const [workStart, setWorkStart] = useState('09:00')
  const [workEnd, setWorkEnd] = useState('18:00')
  const [breakSlots, setBreakSlots] = useState([])
  const [team, setTeam] = useState('')
  const [role, setRole] = useState('')
  const [notif, setNotif] = useState(false)
  const [saving, setSaving] = useState(false)
  const [customize, setCustomize] = useState(false)
  // Unique-ish private default so new users don't land in a shared team.
  // Changeable later in Settings to join a real team.
  const defaultTeam = useMemo(() => `team-${Math.random().toString(36).slice(2, 8)}`, [])

  async function finish() {
    if (workStart >= workEnd) { toast('End time must be after start', 'er'); return }
    const sortedBreaks = [...breakSlots].sort((a, b) => (a.start || '').localeCompare(b.start || ''))
    for (let i = 1; i < sortedBreaks.length; i++) {
      if (sortedBreaks[i].start && sortedBreaks[i].start < sortedBreaks[i - 1].end) {
        toast('Break slots cannot overlap each other', 'er'); return
      }
    }
    for (const bs of breakSlots) {
      if (!bs.start || !bs.end) { toast('Each break slot needs a start and end time', 'er'); return }
      if (bs.end <= bs.start) { toast('Break end must be after start for each slot', 'er'); return }
      if (bs.start < workStart || bs.end > workEnd) { toast('All break slots must be within working hours', 'er'); return }
    }
    setSaving(true)
    const settings = {
      workStart, workEnd, breakSlots,
      team: team.trim() || defaultTeam, role: role.trim(), notif,
    }
    // Upsert, not update: if the auto-create-profile trigger never ran,
    // update() matches 0 rows without error and onboarding loops forever.
    const { error } = await supabase
      .from('profiles')
      .upsert({
        id: user.id,
        settings,
        categories: profile?.categories?.length ? profile.categories : DEFAULT_CATEGORIES,
        name: profile?.name || user?.email?.split('@')[0] || 'User',
        email: user?.email,
      })
    if (error) {
      toast('Failed to save. Check your connection.', 'er')
      console.error(error)
    } else {
      // Membership mode: create a private team row so Team View works
      // immediately. No-op in legacy mode; never blocks onboarding.
      await ensurePrivateTeam(supabase, user.id, settings.team)
      toast('Workspace configured!', 'ok')
      onComplete()
    }
    setSaving(false)
  }

  return (
    <div id="obs">
      <div className="card" style={{ maxWidth: 440, width: '100%' }}>
        <div className="ch">
          <div>
            <h1 className="ct">Start tracking your day</h1>
            <div className="cs">Defaults are ready — 9:00–18:00, standard categories. Change anything later in Settings.</div>
          </div>
        </div>
        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <button className="btn bp bfw" onClick={finish} disabled={saving} style={{ minHeight: 44 }}>
            {saving ? 'Saving…' : 'Start tracking'}
          </button>
          <button type="button" className="details-toggle" aria-expanded={customize}
            onClick={() => setCustomize(v => !v)}>
            Customize <span style={{ color: 'var(--tx3)', fontWeight: 400 }}>(optional)</span>
            <ChevronDown size={14} style={{ transform: customize ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
          </button>
          {customize && (<>
          <div className="tc2">
            <div className="fd"><label htmlFor="ob-work-start">Work Start <span style={{ color: 'var(--tx3)', fontWeight: 400 }}>(optional)</span></label><TimePicker id="ob-work-start" value={workStart} onChange={v => setWorkStart(v)} /></div>
            <div className="fd"><label htmlFor="ob-work-end">Work End <span style={{ color: 'var(--tx3)', fontWeight: 400 }}>(optional)</span></label><TimePicker id="ob-work-end" value={workEnd} onChange={v => setWorkEnd(v)} /></div>
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--tx2)', marginBottom: 6 }}>Break Slots <span style={{ color: 'var(--tx3)', fontWeight: 400 }}>(optional)</span></div>
            {breakSlots.map((bs, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <TimePicker ariaLabel={`Break ${i + 1} start`} value={bs.start} onChange={v => {
                  const next = [...breakSlots]; next[i] = { ...next[i], start: v }; setBreakSlots(next)
                }} style={{ flex: 1 }} />
                <span style={{ color: 'var(--tx3)', fontSize: 11 }}>&rarr;</span>
                <TimePicker ariaLabel={`Break ${i + 1} end`} value={bs.end} onChange={v => {
                  const next = [...breakSlots]; next[i] = { ...next[i], end: v }; setBreakSlots(next)
                }} style={{ flex: 1 }} />
                <button className="ib del" onClick={() => setBreakSlots(breakSlots.filter((_, j) => j !== i))} style={{ flexShrink: 0 }} aria-label="Remove break slot"><X size={12} /></button>
              </div>
            ))}
            <button className="btn bs bsm" onClick={() => setBreakSlots([...breakSlots, { start: '', end: '' }])} style={{ marginTop: 2 }}>+ Add Break Slot</button>
          </div>
          <div className="fd"><label htmlFor="ob-team">Team / Workspace Name <span style={{ color: 'var(--tx3)', fontWeight: 400 }}>(optional — join a team later in Settings)</span></label>
            <input id="ob-team" type="text" placeholder="e.g. Engineering, Design…" maxLength={40} value={team} onChange={e => setTeam(e.target.value)} />
          </div>
          <div className="fd"><label htmlFor="ob-role">Role / Designation <span style={{ color: 'var(--tx3)', fontWeight: 400 }}>(optional)</span></label>
            <input id="ob-role" type="text" placeholder="e.g. Frontend Developer" maxLength={60} value={role} onChange={e => setRole(e.target.value)} />
          </div>
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: 12, background: 'var(--sf2)', border: '1px solid var(--bd2)', borderRadius: 'var(--rs)',
          }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>Hourly Reminders</div>
              <div style={{ fontSize: '11.5px', color: 'var(--tx2)' }}>Browser notification each hour</div>
            </div>
            <button type="button" role="switch" aria-checked={notif} className={`tog${notif ? ' on' : ''}`} onClick={() => {
              const newVal = !notif
              setNotif(newVal)
              if (!newVal) return
              if (typeof Notification === 'undefined') return
              if (Notification.permission === 'default') Notification.requestPermission()
              else if (Notification.permission === 'denied') toast('Notifications blocked. Enable in browser settings.', 'er')
            }} aria-label="Hourly reminders"></button>
          </div>
          <button className="btn bp bfw" onClick={finish} disabled={saving} style={{ minHeight: 44 }}>
            {saving ? 'Saving…' : 'Save and start tracking'}
          </button>
          </>)}
        </div>
      </div>
    </div>
  )
}