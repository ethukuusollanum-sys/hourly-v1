import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../config/supabase'
import { useToast } from '../context/ToastContext'
import { Timer, Mail, Lock, User, Clock, Users, Sparkles, Download, Eye, EyeOff, ArrowLeft, Info, Send } from 'lucide-react'

export default function AuthPage() {
  const { toast } = useToast()
  const navigate = useNavigate()
  const [panel, setPanel] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [vfyEmail, setVfyEmail] = useState('')
  const [resendTimer, setResendTimer] = useState(0)
  const [needsVerify, setNeedsVerify] = useState(false)

  useEffect(() => {
    if (resendTimer > 0) {
      const t = setInterval(() => setResendTimer(v => v - 1), 1000)
      return () => clearInterval(t)
    }
  }, [resendTimer])

  async function doLogin() {
    setError('')
    if (!email.trim() || !password) { setError('Please fill in all fields.'); return }
    setLoading(true)
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (err) {
      setError(friendlyErr(err.code || err.message))
      setNeedsVerify(err.code === 'email_not_confirmed')
      setLoading(false)
    }
  }

  async function doSignup() {
    setError('')
    if (!name.trim()) { setError('Please enter your name.'); return }
    if (!email || !email.includes('@')) { setError('Please enter a valid email.'); return }
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return }
    setLoading(true)
    const { error: err, data } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { name: name.trim().slice(0, 100) },
        emailRedirectTo: window.location.origin + '/',
      },
    })
    if (err) {
      setError(friendlyErr(err.code || err.message))
      setLoading(false)
      return
    }
    if (data?.session) {
      // Email confirmation is disabled: the user is already signed in.
      toast('Account created — welcome!', 'ok')
      setLoading(false)
      return
    }
    setVfyEmail(email.trim())
    setPanel('verify')
    startResendTimer()
    toast('Verification email sent! Check your inbox.', 'ok')
    setLoading(false)
  }

  async function sendPasswordReset() {
    setError('')
    if (!email || !email.includes('@')) { setError('Please enter a valid email.'); return }
    setLoading(true)
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin + '/',
    })
    if (err) {
      setError(friendlyErr(err.code || err.message))
    } else {
      toast('Reset email sent!', 'ok')
      setPanel('forgot-done')
    }
    setLoading(false)
  }

  async function resendVerification(targetEmail) {
    setLoading(true)
    const { error: err } = await supabase.auth.resend({ type: 'signup', email: targetEmail || vfyEmail || email.trim() })
    if (err) { toast(friendlyErr(err.code || err.message), 'er') }
    else { toast('Verification email resent!', 'ok') }
    startResendTimer()
    setLoading(false)
  }

  function startResendTimer() { setResendTimer(30) }

  return (
    <div id="asc">
      <div className="aw">
        <div className="al">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
              <div className="lic"><Timer size={18} color="var(--on-ac)" /></div>
              <div><div className="lnm">Hourly Tracker</div><div className="lsb">Team Edition</div></div>
            </div>
            <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--tx)', lineHeight: 1.3, marginBottom: 10 }}>
              Track every hour.<br />Build your team.
            </div>
            <p style={{ fontSize: 13, color: 'var(--tx2)', lineHeight: 1.7, marginBottom: 28 }}>
              Effortless hourly logging with team visibility, weekly summaries, and Excel exports.
            </p>
          </div>
          <div className="afl">
            <div className="af"><div className="afic"><Clock size={14} color="var(--ac)" /></div>Frictionless hourly activity logging</div>
            <div className="af"><div className="afic"><Users size={14} color="var(--ac)" /></div>See your whole team's day in real-time</div>
            <div className="af"><div className="afic"><Sparkles size={14} color="var(--ac)" /></div>Weekly productivity summaries at a glance</div>
            <div className="af"><div className="afic"><Download size={14} color="var(--ac)" /></div>Advanced Excel export with date filters</div>
          </div>
        </div>
        <div className="ar">
          <div style={{ maxWidth: 340, width: '100%' }}>
            {/* LOGIN */}
            {panel === 'login' && (
              <div id="panel-login">
                <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 4, letterSpacing: '-0.2px' }}>Welcome back</h1>
                <p style={{ fontSize: '12.5px', color: 'var(--tx2)', marginBottom: 20 }}>Sign in to your workspace.</p>
                <div className="fd m3">
                  <label htmlFor="login-email">Email Address</label>
                  <div className="iw hic">
                    <span className="iic"><Mail size={15} color="var(--tx3)" aria-hidden="true" /></span>
                    <input id="login-email" type="email" placeholder="you@company.com" autoComplete="email"
                      value={email} onChange={e => { setEmail(e.target.value); setNeedsVerify(false); setError('') }}
                      onKeyDown={e => { if (e.key === 'Enter') doLogin() }} />
                  </div>
                </div>
                <div className="fd m3">
                  <label htmlFor="login-password">Password</label>
                  <div className="iw hic hicr">
                    <span className="iic"><Lock size={15} color="var(--tx3)" aria-hidden="true" /></span>
                    <input id="login-password" type={showPw ? 'text' : 'password'} placeholder="••••••••" autoComplete="current-password"
                      value={password} onChange={e => setPassword(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') doLogin() }} />
                    <button type="button" className="iic-r" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw}>
                      {showPw ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                    </button>
                  </div>
                </div>
                {error && <div className="errmsg m3" role="alert">{error}</div>}
                {needsVerify && (
                  <button className="btn bs bfw" style={{ marginBottom: 10 }} onClick={() => resendVerification(email.trim())} disabled={loading || resendTimer > 0}>
                    {resendTimer > 0 ? `Resend verification in ${resendTimer}s` : `Resend verification email to ${email}`}
                  </button>
                )}
                <button className="btn bp bfw" onClick={doLogin} disabled={loading}>
                  {loading ? 'Signing in…' : 'Sign In'}
                </button>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14 }}>
                  <button onClick={() => { setPanel('signup'); setError('') }}
                    style={{ background: 'none', border: 'none', color: 'var(--ac)', fontSize: '12.5px', cursor: 'pointer', fontFamily: 'var(--fn)', minHeight: 40, padding: '10px 4px' }}>
                    Create account
                  </button>
                  <button onClick={() => { setPanel('forgot'); setError('') }}
                    style={{ background: 'none', border: 'none', color: 'var(--tx2)', fontSize: '12.5px', cursor: 'pointer', fontFamily: 'var(--fn)', minHeight: 40, padding: '10px 4px' }}>
                    Forgot password?
                  </button>
                </div>
              </div>
            )}

            {/* SIGNUP */}
            {panel === 'signup' && (
              <div id="panel-signup">
                <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 4, letterSpacing: '-0.2px' }}>Create account</h1>
                <p style={{ fontSize: '12.5px', color: 'var(--tx2)', marginBottom: 18 }}>
                  A verification email will be sent to confirm.
                </p>
                <div className="fd m3">
                  <label htmlFor="signup-name">Full Name</label>
                  <div className="iw hic">
                    <span className="iic"><User size={15} color="var(--tx3)" aria-hidden="true" /></span>
                    <input id="signup-name" type="text" placeholder="Jane Doe" autoComplete="name" maxLength={100}
                      value={name} onChange={e => setName(e.target.value)} />
                  </div>
                </div>
                <div className="fd m3">
                  <label htmlFor="signup-email">Email Address</label>
                  <div className="iw hic">
                    <span className="iic"><Mail size={15} color="var(--tx3)" aria-hidden="true" /></span>
                    <input id="signup-email" type="email" placeholder="you@company.com" autoComplete="email"
                      value={email} onChange={e => setEmail(e.target.value)} />
                  </div>
                </div>
                <div className="fd m3">
                  <label htmlFor="signup-password">Password</label>
                  <div className="iw hic hicr">
                    <span className="iic"><Lock size={15} color="var(--tx3)" aria-hidden="true" /></span>
                    <input id="signup-password" type={showPw ? 'text' : 'password'} placeholder="Min 8 characters" minLength={8} autoComplete="new-password"
                      value={password} onChange={e => setPassword(e.target.value)} />
                    <button type="button" className="iic-r" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw}>
                      {showPw ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                    </button>
                  </div>
                </div>
                {error && <div className="errmsg m3" role="alert">{error}</div>}
                <button className="btn bp bfw" onClick={doSignup} disabled={loading}>
                  {loading ? 'Creating…' : 'Create Account'}
                </button>
                <div style={{ textAlign: 'center', marginTop: 14 }}>
                  <button onClick={() => { setPanel('login'); setError('') }}
                    style={{ background: 'none', border: 'none', color: 'var(--ac)', fontSize: '12.5px', cursor: 'pointer', fontFamily: 'var(--fn)', minHeight: 40, padding: '10px 4px' }}>
                    Already have an account? Sign in
                  </button>
                </div>
              </div>
            )}

            {/* VERIFY */}
            {panel === 'verify' && (
              <div id="panel-verify" style={{ textAlign: 'center' }}>
                <div style={{ marginBottom: 10, display: 'flex', justifyContent: 'center' }}>
                  <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--acbg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Mail size={24} color="var(--ac)" />
                  </div>
                </div>
                <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 4, letterSpacing: '-0.2px' }}>Verification email sent!</h1>
                <p style={{ fontSize: '12.5px', color: 'var(--tx2)', marginTop: 6, lineHeight: 1.6 }}>
                  We sent a link to <strong>{vfyEmail}</strong>.<br />
                  Click the link, then sign in below.
                </p>
                <div className="infbox" style={{ marginTop: 16, marginBottom: 16, textAlign: 'left' }}>
                  <Info size={16} color="var(--ac)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Check your spam folder if not received.</span>
                </div>
                <button className="btn bp bfw" onClick={() => { setPanel('login'); setError('') }} style={{ marginBottom: 8 }}>
                  I've verified — Sign in
                </button>
                <button className="btn bs bfw" onClick={() => resendVerification()} disabled={loading || resendTimer > 0}>
                  <Send size={13} />
                  {loading ? 'Sending…' : resendTimer > 0 ? `Resend in ${resendTimer}s` : 'Resend Email'}
                </button>
              </div>
            )}

            {/* FORGOT */}
            {panel === 'forgot' && (
              <div id="panel-forgot">
                <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 4, letterSpacing: '-0.2px' }}>Reset Password</h1>
                <p style={{ fontSize: '12.5px', color: 'var(--tx2)', marginBottom: 18 }}>
                  Enter your email — we'll send a reset link.
                </p>
                <div className="fd m3">
                  <label htmlFor="forgot-email">Email Address</label>
                  <div className="iw hic">
                    <span className="iic"><Mail size={15} color="var(--tx3)" aria-hidden="true" /></span>
                    <input id="forgot-email" type="email" placeholder="you@company.com" autoComplete="email"
                      value={email} onChange={e => setEmail(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') sendPasswordReset() }} />
                  </div>
                </div>
                {error && <div className="errmsg m3" role="alert">{error}</div>}
                <button className="btn bp bfw" onClick={sendPasswordReset} disabled={loading}>
                  {loading ? 'Sending…' : 'Send Reset Link'}
                </button>
                <div style={{ textAlign: 'center', marginTop: 14 }}>
                  <button onClick={() => { setPanel('login'); setError('') }}
                    style={{ background: 'none', border: 'none', color: 'var(--tx2)', fontSize: '12.5px', cursor: 'pointer', fontFamily: 'var(--fn)', minHeight: 40, padding: '10px 4px' }}>
                    <ArrowLeft size={12} style={{ verticalAlign: 'middle', marginRight: 3 }} /> Back to sign in
                  </button>
                </div>
              </div>
            )}

            {/* FORGOT DONE */}
            {panel === 'forgot-done' && (
              <div id="fp-step2" style={{ textAlign: 'center' }}>
                <div style={{ marginBottom: 10, display: 'flex', justifyContent: 'center' }}>
                  <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'var(--acbg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Lock size={24} color="var(--ac)" />
                  </div>
                </div>
                <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 4, letterSpacing: '-0.2px' }}>Check your inbox</h1>
                <p style={{ fontSize: '12.5px', color: 'var(--tx2)', marginTop: 6, lineHeight: 1.6 }}>
                  A password reset link has been sent to <strong>{email}</strong>.
                </p>
                <button className="btn bs bfw" style={{ marginTop: 14 }} onClick={sendPasswordReset} disabled={loading}>
                  {loading ? 'Sending…' : 'Resend reset link'}
                </button>
                <div className="infbox" style={{ marginTop: 16, textAlign: 'left' }}>
                  <Info size={16} color="var(--ac)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Check spam folder if not received.</span>
                </div>
                <div style={{ marginTop: 14 }}>
                  <button onClick={() => { setPanel('login'); setError('') }}
                    style={{ background: 'none', border: 'none', color: 'var(--tx2)', fontSize: '12.5px', cursor: 'pointer', fontFamily: 'var(--fn)', minHeight: 40, padding: '10px 4px' }}>
                    <ArrowLeft size={12} style={{ verticalAlign: 'middle', marginRight: 3 }} /> Back to sign in
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function friendlyErr(code) {
  const m = {
    'user-not-found': 'No account with this email.',
    'user_not_found': 'No account with this email.',
    'wrong-password': 'Incorrect password.',
    'invalid-credential': 'Invalid email or password.',
    'invalid_credentials': 'Invalid email or password.',
    'email-already-in-use': 'Email already registered.',
    'email_taken': 'Email already registered.',
    'weak-password': 'Password must be at least 8 characters.',
    'weak_password': 'Password must be at least 8 characters.',
    'too-many-requests': 'Too many attempts. Please wait.',
    'too_many_requests': 'Too many attempts. Please wait.',
    'network-request-failed': 'Network error.',
    'email_not_confirmed': 'Please verify your email address.',
    'invalid_grant': 'Session expired. Please sign in again.',
  }
  return m[code] || code || 'Something went wrong. Please try again.'
}