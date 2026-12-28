import { useState, useEffect, useRef } from 'react'
import { useAuth } from '../context/AuthContext'
import { useActivities } from '../context/ActivitiesContext'
import { supabase } from '../config/supabase'
import { getToday, H, M, esc, timeToMin, durationMins, isBreakActivity, fmtSlot12, categoryName } from '../lib/helpers'
import CatIcon from '../components/CatIcon'
import { detectTeamMode, fetchMyTeams, fetchTeammateProfiles, getTeammateIds, pickPrimaryTeam } from '../lib/team'
import { Users } from 'lucide-react'

export default function TeamView({ profile }) {
  const { user } = useAuth()
  const { activities } = useActivities()
  const [mates, setMates] = useState([])
  const [teamName, setTeamName] = useState(null)
  const [mode, setMode] = useState('legacy')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const loadSeq = useRef(0)
  const today = getToday()
  const categories = profile?.categories || []

  useEffect(() => {
    loadTeam()
  }, [profile?.settings?.team])

  async function loadTeam() {
    const seq = ++loadSeq.current
    setLoading(true)
    setLoadError(false)
    setMates([])
    const team = profile?.settings?.team
    let ids
    try {
      const detected = await detectTeamMode(supabase, user.id)
      if (seq !== loadSeq.current) return
      setMode(detected)
      if (detected === 'membership') {
        const mine = await fetchMyTeams(supabase, user.id)
        if (seq !== loadSeq.current) return
        setTeamName(pickPrimaryTeam(mine)?.name || null)
      } else {
        setTeamName(null)
        if (!team) { setLoading(false); return }
      }
      ids = await getTeammateIds(supabase, user.id, team)
    } catch (err) {
      console.error('Failed to resolve team', err)
      if (seq === loadSeq.current) { setLoadError(true); setLoading(false) }
      return
    }
    if (seq !== loadSeq.current) return

    let profiles
    try {
      profiles = await fetchTeammateProfiles(supabase, ids)
    } catch (err) {
      console.error('Failed to load teammate profiles', err)
      if (seq === loadSeq.current) { setLoadError(true); setLoading(false) }
      return
    }
    if (seq !== loadSeq.current) return

    setMates(profiles.filter(p => p.id !== user.id).map(p => ({
      uid: p.id,
      name: p.name,
      email: p.email,
      role: p.role || '',
      photoURL: p.photo_url || '',
    })))
    setLoading(false)
  }

  // Teammate rows come from the realtime activities context, so their logs
  // update live instead of freezing at page mount.
  const matesWithActs = mates.map(m => ({
    ...m,
    acts: activities.filter(a => a.user_id === m.uid && a.date === today),
  }))

  const tn = teamName || profile?.settings?.team || 'My Team'
  const myActs = activities.filter(a => a.date === today && a.user_id === user.id)

  function getCat(id) {
    return categories.find(c => c.id === id) || { id, name: id, icon: 'star', color: '#3b82f6' }
  }

  function TeamCard({ name, email, role, acts, isMe, photoURL }) {
    const init = (name || '?').charAt(0).toUpperCase()
    const workActs = acts.filter(a => !a.is_break)
    const last = workActs.length ? [...workActs].sort((a, b) =>
      (a.created_at || '') < (b.created_at || '') ? -1 : 1
    ).pop() : null
    const ttm = workActs.reduce((s, a) => s + durationMins(a), 0)
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes()
    const isA = acts.some(a => {
      if (a.is_break) return false
      const ws = a.work_start ? timeToMin(a.work_start) : null
      if (ws === null) return false
      const dur = parseInt(a.duration) || 0
      return nowMin >= ws && nowMin < ws + dur
    })
    const productive = acts.filter(a => !isBreakActivity(a, categories)).length

    return (
      <section className="tc">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="av av2">
            {photoURL ? <img src={photoURL} alt={`${name || email}'s avatar`} /> : <span aria-label={name}>{init}</span>}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--tx)', margin: 0 }}>
              {esc(name || email)}
              {isMe && <span style={{ fontSize: '10.5px', color: 'var(--ac)', fontFamily: 'var(--mo)', marginLeft: 4 }}>(you)</span>}
            </h3>
            {role && <div className="truncate" style={{ fontSize: 11, color: 'var(--tx2)' }}>{esc(role)}</div>}
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
              <div className={`tdot${isA ? ' on' : ''}`} aria-hidden="true"></div>
              <span style={{ fontSize: 11, color: 'var(--tx3)' }}>{isA ? 'Active now' : 'Offline today'}</span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 20, fontWeight: 700, fontFamily: 'var(--mo)', color: 'var(--tx)' }}>{workActs.length}</div>
            <div style={{ fontSize: 10, color: 'var(--tx3)' }}>tasks</div>
          </div>
        </div>
        {last ? (
          <div style={{
            padding: '9px 11px', background: 'var(--bg)',
            border: '1px solid var(--bd2)', borderRadius: 'var(--rs)',
          }}>
            <div style={{
              fontSize: '10.5px', color: 'var(--tx3)',
              textTransform: 'uppercase', letterSpacing: '0.7px', marginBottom: 3,
            }}>Latest</div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--tx)', overflowWrap: 'anywhere' }}>{esc(last.name)}</div>
            <div style={{ fontSize: 11, color: 'var(--tx2)', marginTop: 1 }}>{fmtSlot12(last.slot)} · {categoryName([], last.category)}</div>
          </div>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--tx3)', textAlign: 'center', padding: 8 }}>
            No activity today
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--tx3)' }}>
          <span>{H(ttm)}h {M(ttm)}m</span>
          <span>{productive} productive</span>
        </div>
      </section>
    )
  }

  if (loading) {
    return (
      <div className="tg">
        {Array(4).fill(0).map((_, i) => (
          <div key={i} className="tc">
            <div className="skel skel-card"></div>
            <div className="skel skel-line" style={{ width: '60%' }}></div>
            <div className="skel skel-line" style={{ width: '40%' }}></div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <>
      <div className="sh2 m5">
        <div>
          <h1 className="st" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={18} aria-hidden="true" /> {esc(tn)}
          </h1>
          <div className="ss">Today · {mates.length + 1} members</div>
        </div>
      </div>
      <div className="tg">
        <TeamCard
          name={profile?.name || user?.email?.split('@')[0]}
          email={user?.email}
          role={profile?.settings?.role}
          acts={myActs}
          isMe={true}
          photoURL={profile?.photo_url}
        />
        {matesWithActs.map(m => (
          <TeamCard key={m.uid} {...m} isMe={false} />
        ))}
      </div>
      {loadError && !loading && (
        <div className="card" style={{ padding: 24, textAlign: 'center' }}>
          <div style={{ fontSize: '13.5px', fontWeight: 600, marginBottom: 8 }}>Couldn't load your team</div>
          <button className="btn bs bsm" onClick={loadTeam}>Retry</button>
        </div>
      )}
      {!mates.length && !loadError && (
        <div style={{
          marginTop: 16, padding: 22, background: 'var(--sf)',
          border: '1px dashed var(--bd2)', borderRadius: 'var(--r)',
          textAlign: 'center', color: 'var(--tx2)',
        }}>
          <div style={{ marginBottom: 6, display: 'flex', justifyContent: 'center' }}>
            <Users size={24} color="var(--tx3)" aria-hidden="true" />
          </div>
          <div style={{ fontSize: '13.5px', fontWeight: 600, marginBottom: 4 }}>No teammates yet</div>
          <div style={{ fontSize: 12 }}>
            {mode === 'membership'
              ? <>Share your team join code from <strong style={{ color: 'var(--ac)' }}>Settings → Team</strong> — colleagues join with the code, not the name.</>
              : <>Ask colleagues to sign up with team name <strong style={{ color: 'var(--ac)' }}>"{esc(tn)}"</strong></>}
          </div>
        </div>
      )}
    </>
  )
}