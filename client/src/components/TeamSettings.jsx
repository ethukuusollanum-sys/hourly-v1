import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { supabase } from '../config/supabase'
import {
  detectTeamMode, fetchMyTeams, pickPrimaryTeam, createTeam,
  joinTeamByCode, leaveTeam, regenerateJoinCode,
  formatJoinCode, isValidJoinCode, normalizeJoinCode,
} from '../lib/team'

// Team card in Settings. Dual-mode (see lib/team.js):
// - legacy: the old free-text team name field, unchanged behaviour,
//   plus a note that invite codes activate after the database update.
// - membership: real teams — create, join by code, copy/regenerate
//   join code (owner), leave. One team at a time in the UI: creating
//   or joining while already in a team switches (leaves the others).
export default function TeamSettings({ profile, onUpdate, team, setTeam, markDirty, teamChanged }) {
  const { user } = useAuth()
  const { toast } = useToast()
  const [mode, setMode] = useState('loading') // loading | legacy | membership
  const [myTeams, setMyTeams] = useState([])
  const [newTeamName, setNewTeamName] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [busy, setBusy] = useState(false)

  const primary = pickPrimaryTeam(myTeams)

  const refresh = useCallback(async () => {
    if (!user?.id) return
    try {
      const detected = await detectTeamMode(supabase, user.id, { force: true })
      setMode(detected)
      if (detected === 'membership') {
        setMyTeams(await fetchMyTeams(supabase, user.id))
      }
    } catch (err) {
      console.error('Failed to load team membership', err)
      setMode('legacy')
    }
  }, [user?.id])

  useEffect(() => { refresh() }, [refresh])

  async function confirmAction(message, title) {
    if (!window.__confirm) return true
    return window.__confirm(message, title)
  }

  // settings.team is display-only in membership mode, but keep it in
  // sync so headers/sidebar show the right name (and legacy clients
  // still display something sensible).
  async function syncDisplayName(name) {
    setTeam(name)
    const result = await onUpdate({
      settings: { ...(profile?.settings || {}), team: name },
    })
    if (result?.error) {
      toast('Team updated, but the display name could not be saved.', 'er')
    }
  }

  async function leaveOthers(keepTeamId) {
    for (const t of myTeams) {
      if (t.id !== keepTeamId) await leaveTeam(supabase, t.id)
    }
  }

  async function handleCreate() {
    const name = newTeamName.trim()
    if (!name) { toast('Enter a team name', 'er'); return }
    if (primary && !(await confirmAction(
      `You are in "${primary.name}". Creating "${name}" will switch you to the new team. Continue?`,
      'Switch team?'))) return
    setBusy(true)
    try {
      const created = await createTeam(supabase, name)
      await leaveOthers(created.id)
      setNewTeamName('')
      await refresh()
      await syncDisplayName(created.name)
      toast(`Team "${created.name}" created. Share join code ${formatJoinCode(created.join_code)}`, 'ok')
    } catch (err) {
      console.error(err)
      toast(err?.message || 'Could not create team', 'er')
    }
    setBusy(false)
  }

  async function handleJoin() {
    if (!isValidJoinCode(joinCode)) {
      toast('Join codes are 8 characters (letters and numbers)', 'er')
      return
    }
    if (primary && !(await confirmAction(
      `You are in "${primary.name}". Joining another team will switch you out of it. Continue?`,
      'Switch team?'))) return
    setBusy(true)
    try {
      const joined = await joinTeamByCode(supabase, normalizeJoinCode(joinCode))
      await leaveOthers(joined.id)
      setJoinCode('')
      await refresh()
      await syncDisplayName(joined.name)
      toast(`Joined "${joined.name}"`, 'ok')
    } catch (err) {
      console.error(err)
      toast(/invalid join code/i.test(err?.message || '')
        ? 'That join code is not valid. Check it and try again.'
        : (err?.message || 'Could not join team'), 'er')
    }
    setBusy(false)
  }

  async function handleLeave(t) {
    if (!(await confirmAction(
      `Leave "${t.name}"? You will no longer see its members' logs, and they will no longer see yours.`,
      'Leave team?'))) return
    setBusy(true)
    try {
      await leaveTeam(supabase, t.id)
      const remaining = myTeams.filter(x => x.id !== t.id)
      setMyTeams(remaining)
      await refresh()
      const next = pickPrimaryTeam(remaining)
      await syncDisplayName(next?.name || `team-${Math.random().toString(36).slice(2, 8)}`)
      toast(`Left "${t.name}"`, 'inf')
    } catch (err) {
      console.error(err)
      toast(err?.message || 'Could not leave team', 'er')
    }
    setBusy(false)
  }

  async function handleRegenerate(t) {
    if (!(await confirmAction(
      'Generate a new join code? The old code will stop working immediately.',
      'Regenerate join code?'))) return
    setBusy(true)
    try {
      const code = await regenerateJoinCode(supabase, t.id)
      setMyTeams(prev => prev.map(x => (x.id === t.id ? { ...x, join_code: code } : x)))
      toast(`New join code: ${formatJoinCode(code)}`, 'ok')
    } catch (err) {
      console.error(err)
      toast(err?.message || 'Could not regenerate join code', 'er')
    }
    setBusy(false)
  }

  async function copyCode(t) {
    const code = formatJoinCode(t.join_code)
    try {
      await navigator.clipboard.writeText(code)
      toast('Join code copied', 'ok')
    } catch {
      toast(`Join code: ${code}`, 'inf')
    }
  }

  return (
    <div className="card m4">
      <div className="ch"><div className="ct">Team</div></div>
      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {mode === 'loading' && (
          <div style={{ fontSize: 12, color: 'var(--tx3)' }}>Loading team…</div>
        )}

        {mode === 'legacy' && (<>
          <div className="fd"><label htmlFor="set-team">Team / Workspace Name</label>
            <input id="set-team" type="text" value={team} onChange={e => { setTeam(e.target.value); markDirty() }} />
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--tx3)' }}>
            Same team name = shared Team View. Team invite codes activate
            after the database update — until then this name is how
            teammates find each other.
          </div>
          {teamChanged && (
            <div role="alert" style={{ fontSize: '11.5px', color: 'var(--or)' }}>
              Changing your team changes who can see your logs in Team View.
            </div>
          )}
        </>)}

        {mode === 'membership' && (<>
          {myTeams.length === 0 && (
            <div style={{ fontSize: 12, color: 'var(--tx2)' }}>
              You are not in a team yet. Create one and share its join
              code, or join a colleague's team with their code.
            </div>
          )}
          {myTeams.map(t => (
            <div key={t.id} style={{
              border: '1px solid var(--bd2)', borderRadius: 'var(--rs)',
              padding: 12, display: 'flex', flexDirection: 'column', gap: 8,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--tx)' }}>{t.name}</div>
                  <div style={{ fontSize: '11.5px', color: 'var(--tx3)' }}>
                    {t.role === 'owner' ? 'Owner' : 'Member'}
                    {primary?.id === t.id && myTeams.length > 1 ? ' · primary team' : ''}
                  </div>
                </div>
                <button type="button" className="btn bs bsm" disabled={busy}
                  onClick={() => handleLeave(t)} style={{ minHeight: 40 }}>
                  Leave
                </button>
              </div>
              {t.join_code && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: '11.5px', color: 'var(--tx3)' }}>Join code</span>
                <code style={{
                  fontFamily: 'var(--mo)', fontSize: 14, fontWeight: 700,
                  letterSpacing: '1px', color: 'var(--tx)',
                }}>{formatJoinCode(t.join_code)}</code>
                <button type="button" className="btn bs bsm" disabled={busy}
                  onClick={() => copyCode(t)} style={{ minHeight: 40 }}>
                  Copy
                </button>
                {t.role === 'owner' && (
                  <button type="button" className="btn bs bsm" disabled={busy}
                    onClick={() => handleRegenerate(t)} style={{ minHeight: 40 }}>
                    Regenerate
                  </button>
                )}
              </div>
              )}
              <div style={{ fontSize: '11.5px', color: 'var(--tx3)' }}>
                {t.join_code
                  ? <>Anyone with this code can join and see members' logs.{t.role === 'owner' ? ' Regenerate it if it leaks.' : ''}</>
                  : 'Only the team owner can see and share the join code.'}
              </div>
            </div>
          ))}

          <div className="fd">
            <label htmlFor="team-new-name">Create a team</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input id="team-new-name" type="text" maxLength={60}
                placeholder="e.g. Design Team" value={newTeamName}
                onChange={e => setNewTeamName(e.target.value)} style={{ flex: 1 }} />
              <button type="button" className="btn bp" disabled={busy || !newTeamName.trim()}
                onClick={handleCreate} style={{ minHeight: 40 }}>
                Create
              </button>
            </div>
          </div>

          <div className="fd">
            <label htmlFor="team-join-code">Join with a code</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input id="team-join-code" type="text" maxLength={11}
                placeholder="XXXXX-XXXXX" autoComplete="off" autoCapitalize="characters"
                value={joinCode} onChange={e => setJoinCode(e.target.value)}
                style={{ flex: 1, fontFamily: 'var(--mo)', letterSpacing: '1px' }} />
              <button type="button" className="btn bp" disabled={busy || !joinCode.trim()}
                onClick={handleJoin} style={{ minHeight: 40 }}>
                Join
              </button>
            </div>
          </div>

          <div style={{ fontSize: '11.5px', color: 'var(--tx3)' }}>
            Access comes from team membership only — the team name by
            itself grants nothing.
          </div>
        </>)}
      </div>
    </div>
  )
}
