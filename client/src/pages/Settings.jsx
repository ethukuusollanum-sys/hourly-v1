import { useState, useEffect, useRef } from 'react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { supabase } from '../config/supabase'
import { THEMES, DAYS, applyTheme, applyMode, loadMode, esc, hexToRgba } from '../lib/helpers'
import { Camera, LogOut, Pencil, Trash2, Download, HelpCircle, Mail, Info, ExternalLink, SwitchCamera, Sun, Moon, X } from 'lucide-react'
import TimePicker from '../components/TimePicker'
import CatIcon from '../components/CatIcon'

export default function Settings({ profile, onUpdate }) {
  const { user } = useAuth()
  const { toast } = useToast()
  const settings = profile?.settings || {}

  const [name, setName] = useState(profile?.name || '')
  const [role, setRole] = useState(settings?.role || '')
  const [workStart, setWorkStart] = useState(settings?.workStart || '09:00')
  const [workEnd, setWorkEnd] = useState(settings?.workEnd || '18:00')
  const [breakSlots, setBreakSlots] = useState(settings?.breakSlots || [])
  const [team, setTeam] = useState(settings?.team || '')
  const [notif, setNotif] = useState(settings?.notif || false)
  const [workingDays, setWorkingDays] = useState(settings?.workingDays || [1, 2, 3, 4, 5, 6])
  const [uiMode, setUiMode] = useState(loadMode())
  const [selectedTheme, setSelectedTheme] = useState(
    THEMES.findIndex(t => t.ac === (settings?.theme?.ac || '#00d4aa'))
  )
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)

  const dirtyRef = useRef(false)
  useEffect(() => { dirtyRef.current = dirty }, [dirty])
  const [initialMode] = useState(() => loadMode())

  useEffect(() => {
    if (!profile || dirtyRef.current) return // don't wipe unsaved edits on profile refresh
    setName(profile.name || '')
    setRole(profile.settings?.role || '')
    setWorkStart(profile.settings?.workStart || '09:00')
    setWorkEnd(profile.settings?.workEnd || '18:00')
    setBreakSlots(profile.settings?.breakSlots || [])
    setTeam(profile.settings?.team || '')
    setNotif(profile.settings?.notif || false)
    setWorkingDays(profile.settings?.workingDays || [1, 2, 3, 4, 5, 6])
    const ti = THEMES.findIndex(t => t.ac === (profile.settings?.theme?.ac || '#00d4aa'))
    setSelectedTheme(ti >= 0 ? ti : 0)
  }, [profile])

  function toggleDay(dayIdx) {
    setWorkingDays(prev => {
      if (prev.includes(dayIdx)) {
        if (prev.length <= 1) return prev
        return prev.filter(d => d !== dayIdx)
      }
      return [...prev, dayIdx].sort()
    })
    markDirty()
  }

  function markDirty() { setDirty(true) }

  function previewTheme(idx) {
    setSelectedTheme(idx)
    applyTheme(THEMES[idx])
    markDirty()
  }

  function toggleMode() {
    const next = uiMode === 'dark' ? 'light' : 'dark'
    setUiMode(next)
    applyMode(next)
    markDirty()
  }

  const teamChanged = team.trim() !== (settings?.team || '')

  function discardChanges() {
    setName(profile?.name || '')
    setRole(settings?.role || '')
    setWorkStart(settings?.workStart || '09:00')
    setWorkEnd(settings?.workEnd || '18:00')
    setBreakSlots(settings?.breakSlots || [])
    setTeam(settings?.team || '')
    setNotif(settings?.notif || false)
    setWorkingDays(settings?.workingDays || [1, 2, 3, 4, 5, 6])
    const ti = THEMES.findIndex(t => t.ac === (settings?.theme?.ac || '#00d4aa'))
    setSelectedTheme(ti >= 0 ? ti : 0)
    applyTheme(settings?.theme || THEMES[0])
    setUiMode(initialMode)
    applyMode(initialMode)
    setDirty(false)
    toast('Changes discarded', 'inf')
  }

  async function saveSettings() {
    if (teamChanged && window.__confirm) {
      const ok = await window.__confirm(
        'Changing your team name changes who can see your logs in Team View. Continue?',
        'Change team?')
      if (!ok) return
    }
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
    const theme = selectedTheme >= 0 ? THEMES[selectedTheme] : (settings?.theme || THEMES[0])

    const newSettings = {
      ...settings,
      workStart, workEnd,
      breakSlots,
      // Empty team keeps the current (private) team — never fall back to a
      // shared guessable name like 'My Team'.
      team: team.trim() || settings?.team || `team-${Math.random().toString(36).slice(2, 8)}`,
      role: role.trim(), notif, theme, workingDays,
    }

    const updates = {
      name: name.trim() || profile?.name,
      settings: newSettings,
    }

    const result = await onUpdate(updates)
    if (result?.error) {
      setSaving(false)
      toast('Could not save settings. Check your connection.', 'er')
      return
    }
    applyTheme(theme)
    // Keep auth metadata name in sync (supabase user object has no .update()).
    supabase.auth.updateUser({ data: { name: name.trim() } }).catch(() => {})
    localStorage.setItem('ht_theme', JSON.stringify(theme))
    setDirty(false)
    toast('Settings saved!', 'ok')
    setSaving(false)
  }

  async function doLogout() {
    await supabase.auth.signOut()
  }

  const init = (profile?.name || user?.email?.split('@')[0] || '?').charAt(0).toUpperCase()

  return (
    <div style={{ maxWidth: 500, margin: '0 auto' }}>
      <h1 className="sr-only">Profile &amp; Settings</h1>
      <h2 style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 10 }}>Profile</h2>
      <div className="card m4">
        <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ position: 'relative', display: 'inline-flex' }}>
              <button
                type="button"
                className="av av3"
                style={{ cursor: 'pointer', border: 'none', padding: 0, fontFamily: 'var(--fn)' }}
                onClick={() => document.getElementById('pic_input')?.click()}
                aria-label="Change profile photo"
              >
                {profile?.photo_url ? <img src={profile.photo_url} alt="" /> : init}
              </button>
              <button type="button" className="pic-badge" aria-label="Change profile photo"
                onClick={() => document.getElementById('pic_input')?.click()}>
                <Camera size={12} color="#000" aria-hidden="true" />
              </button>
            </div>
            <input aria-label="Upload profile photo"
              type="file" id="pic_input" accept="image/*" style={{ display: 'none' }}
              onChange={e => { if (window.__cropModal) window.__cropModal.open(e.target); else { e.target.value=''; toast('Photo editor is still loading — try again', 'inf') } }}
            />
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{esc(profile?.name || user?.email)}</div>
              <div style={{ fontSize: '11.5px', color: 'var(--tx2)', marginTop: 2 }}>{esc(user?.email)}</div>
              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                <button onClick={() => document.getElementById('pic_input')?.click()}
                  style={{ background: 'none', border: 'none', color: 'var(--ac)', fontSize: 11, cursor: 'pointer', fontFamily: 'var(--fn)', minHeight: 40, padding: '10px 4px' }}>
                  {profile?.photo_url ? 'Replace photo' : 'Add photo'}
                </button>
                {profile?.photo_url && (
                  <button onClick={async () => {
                    const result = await onUpdate({ photo_url: '' })
                    toast(result?.error ? 'Could not remove photo' : 'Profile photo removed.', result?.error ? 'er' : 'inf')
                  }} style={{ background: 'none', border: 'none', color: 'var(--red)', fontSize: 11, cursor: 'pointer', fontFamily: 'var(--fn)', minHeight: 40, padding: '10px 4px' }}>
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="fd">
            <label htmlFor="set-name">Display Name</label>
            <input id="set-name" type="text" autoComplete="name" value={name} onChange={e => { setName(e.target.value); markDirty() }} />
          </div>
          <div className="fd">
            <label htmlFor="set-role">Role</label>
            <input id="set-role" type="text" value={role} onChange={e => { setRole(e.target.value); markDirty() }} />
          </div>
          <div className="fd">
            <label htmlFor="set-email">Email (read-only)</label>
            <input id="set-email" type="email" value={user?.email || ''} disabled style={{ opacity: 0.55 }} />
          </div>
        </div>
      </div>

      <h2 style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 10, marginTop: 24 }}>Appearance</h2>

      <div className="card m4">
        <div className="ch"><div className="ct">Theme Color</div></div>
        <div style={{ padding: 18 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {THEMES.map((t, i) => (
              <button
                type="button"
                key={t.name}
                className={`theme-opt${i === selectedTheme ? ' on' : ''}`}
                style={{ background: t.ac }}
                title={t.name}
                aria-label={`Theme: ${t.name}`}
                aria-pressed={i === selectedTheme}
                onClick={() => previewTheme(i)}
              />
            ))}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--tx2)', marginTop: 8 }}>
            {THEMES[Math.max(0, selectedTheme)]?.name}
          </div>
        </div>
      </div>

      <div className="card m4">
        <div className="ch"><div className="ct">Display Mode</div></div>
        <div style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {uiMode === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
              <span style={{ fontSize: 13, fontWeight: 600 }}>{uiMode === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>
            </div>
            <button type="button" role="switch" aria-checked={uiMode === 'light'} className={`tog${uiMode === 'light' ? ' on' : ''}`} onClick={toggleMode} aria-label="Light mode" />
          </div>
        </div>
      </div>

      <div className="card m4">
        <div className="ch"><div className="ct">Working Hours</div></div>
        <div style={{ padding: 18 }}>
          <div className="tc2">
            <div className="fd"><label htmlFor="set-work-start">Start</label>
              <TimePicker id="set-work-start" value={workStart} onChange={v => { setWorkStart(v); markDirty() }} style={{ width: '100%' }} />
            </div>
            <div className="fd"><label htmlFor="set-work-end">End</label>
              <TimePicker id="set-work-end" value={workEnd} onChange={v => { setWorkEnd(v); markDirty() }} style={{ width: '100%' }} />
            </div>
          </div>
          <div style={{ marginTop: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--tx2)', marginBottom: 8 }}>Break Slots <span style={{ color: 'var(--tx3)', fontWeight: 400, fontSize: 11 }}>(optional)</span></div>
            {breakSlots.map((bs, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <TimePicker ariaLabel={`Break ${i + 1} start`} value={bs.start} onChange={v => {
                  const next = [...breakSlots]
                  next[i] = { ...next[i], start: v }
                  setBreakSlots(next); markDirty()
                }} style={{ flex: 1 }} />
                <span style={{ color: 'var(--tx3)', fontSize: 11 }}>&rarr;</span>
                <TimePicker ariaLabel={`Break ${i + 1} end`} value={bs.end} onChange={v => {
                  const next = [...breakSlots]
                  next[i] = { ...next[i], end: v }
                  setBreakSlots(next); markDirty()
                }} style={{ flex: 1 }} />
                <button className="ib del" onClick={() => {
                  setBreakSlots(breakSlots.filter((_, j) => j !== i)); markDirty()
                }} style={{ flexShrink: 0 }} aria-label="Remove break slot"><X size={12} /></button>
              </div>
            ))}
            <button className="btn bs bsm" onClick={() => {
              setBreakSlots([...breakSlots, { start: '', end: '' }]); markDirty()
            }} style={{ marginTop: 4 }}>+ Add Break Slot</button>
          </div>
        </div>
      </div>

      <div className="card m4">
        <div className="ch"><div className="ct">Team</div></div>
        <div style={{ padding: 18 }}>
          <div className="fd"><label htmlFor="set-team">Team / Workspace Name</label>
            <input id="set-team" type="text" value={team} onChange={e => { setTeam(e.target.value); markDirty() }} />
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--tx3)', marginTop: 7 }}>
            Same team name = shared Team View.
          </div>
          {teamChanged && (
            <div role="alert" style={{ fontSize: '11.5px', color: 'var(--or)', marginTop: 7 }}>
              Changing your team changes who can see your logs in Team View.
            </div>
          )}
        </div>
      </div>

      <h2 style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 10, marginTop: 24 }}>Working Schedule</h2>
      <div className="card m4">
        <div className="ch"><div className="ct">Working Days</div></div>
        <div style={{ padding: 18 }}>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {[0, 1, 2, 3, 4, 5, 6].map(i => (
              <button
                type="button"
                key={i}
                className={`chip${workingDays.includes(i) ? ' on' : ''}`}
                aria-pressed={workingDays.includes(i)}
                aria-label={`${DAYS[i]}${workingDays.includes(i) ? ' (working day)' : ''}`}
                onClick={() => toggleDay(i)}
                style={{ flex: 1, minWidth: 40, textAlign: 'center', padding: '6px 8px', fontSize: 11 }}
              >
                {DAYS[i]}
              </button>
            ))}
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--tx3)', marginTop: 8 }}>
            {workingDays.length >= 7
              ? 'Every day is a working day'
              : `${workingDays.map(i => DAYS[i]).join(', ')} — working days`}
          </div>
        </div>
      </div>

      <h2 style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 10, marginTop: 24 }}>Account</h2>

      <div className="card m4">
        <div style={{ padding: '4px 18px', display: 'flex', flexDirection: 'column' }}>
          <button type="button" className="cat-row" style={{ cursor: 'pointer', width: '100%', background: 'none', border: 'none', borderBottom: '1px solid var(--bd)', fontFamily: 'var(--fn)', textAlign: 'left', minHeight: 48 }} onClick={() => { if (window.__openAccSwitcher) window.__openAccSwitcher() }}>
            <div style={{ width: 12, height: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tx2)' }}>
              <SwitchCamera size={14} />
            </div>
            <div style={{ flex: 1, fontSize: 13, fontWeight: 500, color: 'var(--tx)' }}>Switch User</div>
            <ExternalLink size={12} color="var(--tx3)" aria-hidden="true" />
          </button>
          <button type="button" className="cat-row" style={{ cursor: 'pointer', width: '100%', background: 'none', border: 'none', fontFamily: 'var(--fn)', textAlign: 'left', minHeight: 48 }} onClick={doLogout}>
            <div style={{ width: 12, height: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--red)' }}>
              <LogOut size={14} />
            </div>
            <div style={{ flex: 1, fontSize: 13, fontWeight: 500, color: 'var(--red)' }}>Sign Out</div>
          </button>
        </div>
      </div>

      <h2 style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 10, marginTop: 24 }}>Application</h2>

      <div className="card m4">
        <div style={{ padding: '4px 18px', display: 'flex', flexDirection: 'column' }}>
          <button type="button" className="cat-row" style={{ cursor: 'pointer', width: '100%', background: 'none', border: 'none', borderBottom: '1px solid var(--bd)', fontFamily: 'var(--fn)', textAlign: 'left', minHeight: 48 }} onClick={() => { if (window.__openExport) window.__openExport(); else toast('Export is still loading — try again', 'inf') }}>
            <div style={{ width: 12, height: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tx2)' }}>
              <Download size={14} />
            </div>
            <div style={{ flex: 1, fontSize: 13, fontWeight: 500, color: 'var(--tx)' }}>Export Data</div>
            <ExternalLink size={12} color="var(--tx3)" aria-hidden="true" />
          </button>
          <div style={{ padding: 0, border: 'none' }}>
            <div className="ch" style={{ borderBottom: 'none', padding: '12px 0' }}>
              <div className="ct" style={{ fontSize: 13, fontWeight: 500, color: 'var(--tx)' }}>Notifications</div>
              <button type="button" role="switch" aria-checked={notif} className={`tog${notif ? ' on' : ''}`} onClick={() => {
                const newVal = !notif
                setNotif(newVal)
                markDirty()
                if (!newVal) return
                if (typeof Notification === 'undefined') return
                if (Notification.permission === 'default') Notification.requestPermission()
                else if (Notification.permission === 'denied') toast('Notifications blocked. Enable in browser settings.', 'er')
              }} aria-label="Notifications" />
            </div>
          </div>
        </div>
      </div>

      <div className="card m4">
        <div className="ch">
          <div className="ct">Categories</div>
          <button className="btn bs bsm" onClick={() => { if (window.__categoryModal) window.__categoryModal.open(); else toast('Category editor is still loading — try again', 'inf') }}>+ Add</button>
        </div>
        <div style={{ padding: '4px 18px' }}>
          {(profile?.categories || []).map(c => {
            const tagBg = hexToRgba(c.color, 0.12)
            const tagBd = hexToRgba(c.color, 0.25)
            const isDef = ['Work', 'Break', 'Meeting', 'Learning'].includes(c.id)
            return (
              <div key={c.id} className="cat-row">
                <div className="cat-swatch" style={{ background: c.color }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--tx)' }}>
                    <CatIcon icon={c.icon} size={12} /> {esc(c.name)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--tx3)' }}>
                    {isDef ? 'Default' : 'Custom'}
                  </div>
                </div>
                <span className="tag" style={{ background: tagBg, color: c.color, border: `1px solid ${tagBd}` }}>
                  <CatIcon icon={c.icon} size={10} /> {c.name}
                </span>
                <div style={{ display: 'flex', gap: 4, marginLeft: 8 }}>
                  <button type="button" className="ib" aria-label={`Edit category ${c.name}`} onClick={() => { if (window.__categoryModal) window.__categoryModal.open(c.id); else toast('Category editor is still loading — try again', 'inf') }}>
                    <Pencil size={12} />
                  </button>
                  {!isDef && (
                    <button type="button" className="ib del" aria-label={`Delete category ${c.name}`} onClick={async () => {
                      const confirmed = await window.__confirm(`Delete "${c.name}"?`, 'Delete Category')
                      if (!confirmed) return
                      const updated = (profile?.categories || []).filter(cat => cat.id !== c.id)
                      const result = await onUpdate({ categories: updated })
                      toast(result?.error ? 'Could not delete category' : 'Deleted', result?.error ? 'er' : 'inf')
                    }}>
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="infbox" style={{ marginBottom: 14 }}>
        <Info size={16} color="var(--ac)" style={{ flexShrink: 0, marginTop: 2 }} />
        <span>The <strong style={{ color: 'var(--tx)' }}>Break</strong> category is excluded from focus score calculations.</span>
      </div>

      <h2 style={{ fontSize: 11, fontWeight: 700, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: 10, marginTop: 24 }}>Support</h2>

      <div className="card m4">
        <div style={{ padding: '4px 18px', display: 'flex', flexDirection: 'column' }}>
          <a href="https://github.com/ethukuusollanum-sys/hourly-v1/issues" style={{ textDecoration: 'none' }} className="cat-row">
            <div style={{ width: 12, height: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tx2)' }}>
              <Mail size={14} />
            </div>
            <div style={{ flex: 1, fontSize: 13, fontWeight: 500, color: 'var(--tx)' }}>Contact Us</div>
            <ExternalLink size={12} color="var(--tx3)" />
          </a>
          <a href="https://github.com/ethukuusollanum-sys/hourly-v1" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }} className="cat-row">
            <div style={{ width: 12, height: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tx2)' }}>
              <HelpCircle size={14} />
            </div>
            <div style={{ flex: 1, fontSize: 13, fontWeight: 500, color: 'var(--tx)' }}>Help & Support</div>
            <ExternalLink size={12} color="var(--tx3)" />
          </a>
          <a href="https://github.com/ethukuusollanum-sys/hourly-v1" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }} className="cat-row">
            <div style={{ width: 12, height: 12, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--tx2)' }}>
              <Info size={14} />
            </div>
            <div style={{ flex: 1, fontSize: 13, fontWeight: 500, color: 'var(--tx)' }}>Privacy Policy</div>
            <ExternalLink size={12} color="var(--tx3)" />
          </a>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginTop: 24 }}>
        <button className="btn bp" style={{ flex: 1 }} onClick={saveSettings} disabled={!dirty || saving}>
          {saving ? 'Saving…' : dirty ? 'Save Changes' : 'Saved'}
        </button>
      </div>
      {dirty && <div style={{ height: 72 }} aria-hidden="true" />}
      {dirty && (
        <div className="sticky-save-bar" role="region" aria-label="Unsaved changes">
          <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: 'var(--tx)' }}>Unsaved changes</span>
          <button className="btn bs" onClick={discardChanges} disabled={saving} style={{ minHeight: 40 }}>Discard</button>
          <button className="btn bp" onClick={saveSettings} disabled={saving} style={{ minHeight: 40 }}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}
    </div>
  )
}