import React, { useState } from 'react';
import { ArrowRight, Sparkles, ShieldCheck, Video, MessageSquare, X, Eye, EyeOff } from 'lucide-react';
import { ConnectorsLogo } from './ConnectorsLogo';
import { api, setToken } from '../services/api';
import type { User } from '../types';

interface Props {
  initialMode?: 'login' | 'register';
  onBack?: () => void;
  onAuthenticated: (user: User) => void;
}

export const AuthScreen: React.FC<Props> = ({ initialMode = 'login', onBack, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [forgotLoading, setForgotLoading] = useState(false);
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [googleName, setGoogleName] = useState('');
  const [googleEmail, setGoogleEmail] = useState('');
  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [forgotNotice, setForgotNotice] = useState('');
  const [forgotError, setForgotError] = useState('');
  const googleClientId =
    import.meta.env.VITE_GOOGLE_CLIENT_ID ||
    '711533074799-0m3m2fmumjubn3i0h4df2ppvj85nrkvd.apps.googleusercontent.com';

  const handleGoogleClick = () => {
    if (!googleClientId) {
      setShowGoogleModal(true);
      return;
    }
    const existingScript = document.getElementById('google-gsi-script');
    const launchGsi = () => {
      const g = (window as any).google;
      if (g?.accounts?.oauth2) {
        const tokenClient = g.accounts.oauth2.initTokenClient({
          client_id: googleClientId,
          scope: 'openid email profile',
          callback: async (tokenResp: { access_token?: string; error?: string }) => {
            if (tokenResp.error || !tokenResp.access_token) {
              setError(tokenResp.error || 'Google sign-in was cancelled');
              return;
            }
            setLoading(true);
            try {
              const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                headers: { Authorization: `Bearer ${tokenResp.access_token}` },
              });
              const profile = (await userInfoRes.json()) as { email?: string; name?: string };
              if (!profile.email) throw new Error('Could not read Google email');
              const res = await api.googleLogin({ email: profile.email, name: profile.name });
              setToken(res.token);
              onAuthenticated(res.user);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Google login failed');
            } finally {
              setLoading(false);
            }
          },
        });
        tokenClient.requestAccessToken();
        return;
      }
      if (!g?.accounts?.id) {
        setShowGoogleModal(true);
        return;
      }
      g.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (resp: { credential?: string }) => {
          if (!resp.credential) return;
          setLoading(true);
          try {
            const res = await api.googleLogin({ idToken: resp.credential });
            setToken(res.token);
            onAuthenticated(res.user);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Google login failed');
          } finally {
            setLoading(false);
          }
        },
      });
      g.accounts.id.prompt();
    };
    if (!existingScript) {
      const s = document.createElement('script');
      s.id = 'google-gsi-script';
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = launchGsi;
      document.head.appendChild(s);
    } else {
      launchGsi();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register({ name, email, password, title, department });
      setToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await api.demoLogin();
      setToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        height: '100vh',
        width: '100vw',
        display: 'grid',
        gridTemplateColumns: 'minmax(320px, 1.1fr) minmax(380px, 1fr)',
        background: 'var(--bg-app)',
        overflow: 'auto',
      }}
    >
      {/* Left Brand Hero */}
      <div
        style={{
          background: '#0F172A',
          color: '#FFFFFF',
          padding: '48px 52px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <ConnectorsLogo size={40} lightText />
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              style={{ color: '#CBD5E1', fontSize: 13, fontWeight: 600 }}
            >
              ← Back to Home
            </button>
          )}
        </div>

        <div style={{ maxWidth: 460 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.1)',
              fontSize: 12.5,
              fontWeight: 600,
              marginBottom: 20,
              color: '#67E8F9',
            }}
          >
            <Sparkles size={14} /> Unified Communication & AI Collaboration
          </div>
          <h1 style={{ fontSize: 38, lineHeight: 1.15, fontWeight: 800, marginBottom: 16 }}>
            Where teams connect, call, and ship together.
          </h1>
          <p style={{ fontSize: 15.5, lineHeight: 1.6, color: '#CBD5E1', marginBottom: 32 }}>
            Connectors brings real-time messaging, WebRTC HD video meetings, team channels, file sharing, and
            AI-powered summaries into one fast, distraction-free workspace.
          </p>

          <div style={{ display: 'grid', gap: 14 }}>
            {[
              { icon: MessageSquare, text: 'Real-time 1:1 & group chat with threads, voice notes & reactions' },
              { icon: Video, text: 'Native WebRTC audio & video calls with screen sharing & recording' },
              { icon: ShieldCheck, text: 'Role-based team channels, file permissions & session security' },
            ].map((item, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, color: '#E2E8F0', fontSize: 14 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: 'rgba(79,70,229,0.35)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <item.icon size={17} color="#67E8F9" />
                </div>
                <span>{item.text}</span>
              </div>
            ))}
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: '#94A3B8' }}>
          Connectors Platform • Built for modern distributed teams
        </div>
      </div>

      {/* Right Auth Form */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 36 }}>
        <div className="card" style={{ width: '100%', maxWidth: 420, padding: 32, boxShadow: 'var(--shadow-lg)' }}>
          <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 6 }}>
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 24 }}>
            {mode === 'login'
              ? 'Sign in to your Connectors workspace'
              : 'Join your team on Connectors in seconds'}
          </p>

          {error && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 13,
                fontWeight: 500,
                marginBottom: 16,
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {mode === 'register' && (
              <>
                <div>
                  <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>Full Name</label>
                  <input
                    className="input"
                    required
                    placeholder="Jordan Taylor"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>Role / Title</label>
                    <input
                      className="input"
                      placeholder="Product Designer"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>Department</label>
                    <input
                      className="input"
                      placeholder="Design"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>Work Email</label>
              <input
                className="input"
                type="email"
                required
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                <label style={{ fontSize: 12.5, fontWeight: 600 }}>Password</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(email);
                      setForgotStep('request');
                      setResetCode('');
                      setResetNewPass('');
                      setForgotNotice('');
                      setForgotError('');
                      setShowForgotModal(true);
                    }}
                    style={{ fontSize: 12, color: 'var(--brand-primary)', fontWeight: 600 }}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={{ paddingRight: 38 }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                    display: 'flex',
                    alignItems: 'center',
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button className="btn btn-primary" type="submit" disabled={loading} style={{ marginTop: 4, height: 42 }}>
              {loading ? 'Connecting...' : mode === 'login' ? 'Sign In' : 'Create Account'}
              <ArrowRight size={16} />
            </button>
          </form>

          <div style={{ margin: '18px 0', display: 'flex', alignItems: 'center', gap: 10, color: 'var(--text-muted)', fontSize: 12 }}>
            <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
            OR
            <div style={{ flex: 1, height: 1, background: 'var(--border-subtle)' }} />
          </div>

          <button
            className="btn btn-secondary"
            type="button"
            onClick={handleGoogleClick}
            disabled={loading}
            style={{ width: '100%', marginBottom: 10, height: 40 }}
          >
            <svg width="17" height="17" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continue with Google
          </button>

          <button className="btn btn-secondary" type="button" onClick={handleDemo} disabled={loading} style={{ width: '100%' }}>
            <Sparkles size={15} color="var(--brand-primary)" />
            One-Click Demo Workspace (Alex Rivera)
          </button>

          <div style={{ marginTop: 20, textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
            {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError('');
              }}
              style={{ color: 'var(--brand-primary)', fontWeight: 600 }}
            >
              {mode === 'login' ? 'Sign up' : 'Sign in'}
            </button>
          </div>
        </div>
      </div>
      {/* Google Sign-In Modal */}
      {showGoogleModal && (
        <div className="modal-backdrop" onClick={() => setShowGoogleModal(false)}>
          <div className="modal-card" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <svg width="18" height="18" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                Sign in with Google
              </h3>
              <button className="btn-icon" onClick={() => setShowGoogleModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form
              className="modal-body"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!googleEmail.trim()) return;
                setLoading(true);
                try {
                  const res = await api.googleLogin({ email: googleEmail, name: googleName });
                  setToken(res.token);
                  onAuthenticated(res.user);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Google login failed');
                } finally {
                  setLoading(false);
                }
              }}
            >
              <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Choose or enter your Google account to sign in to Connectors:
              </p>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>Full Name</label>
                <input
                  className="input"
                  required
                  placeholder="Your Google Name"
                  value={googleName}
                  onChange={(e) => setGoogleName(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>Google Email</label>
                <input
                  className="input"
                  type="email"
                  required
                  placeholder="you@gmail.com"
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                />
              </div>
              <button className="btn btn-primary" type="submit" disabled={loading} style={{ marginTop: 4 }}>
                Continue as Google User
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="modal-backdrop" onClick={() => setShowForgotModal(false)}>
          <div className="modal-card" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Reset your password</h3>
              <button className="btn-icon" onClick={() => setShowForgotModal(false)}>
                <X size={18} />
              </button>
            </div>
            {forgotStep === 'request' ? (
              <form
                className="modal-body"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setForgotError('');
                  setForgotNotice('');
                  setForgotLoading(true);
                  try {
                    const res = await api.forgotPassword(forgotEmail);
                    setForgotNotice(res.message);
                    setForgotStep('reset');
                  } catch (err) {
                    setForgotError(err instanceof Error ? err.message : 'Failed to send reset code');
                  } finally {
                    setForgotLoading(false);
                  }
                }}
              >
                <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Enter your account email to receive a 6-digit reset code.
                </p>
                {forgotError && (
                  <div style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', color: 'var(--danger)', fontSize: 12.5 }}>
                    {forgotError}
                  </div>
                )}
                <div>
                  <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>Work Email</label>
                  <input
                    className="input"
                    type="email"
                    required
                    placeholder="you@company.com"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                  />
                </div>
                <button className="btn btn-primary" type="submit" disabled={forgotLoading}>
                  {forgotLoading ? 'Sending...' : 'Send Reset Code'}
                </button>
              </form>
            ) : (
              <form
                className="modal-body"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setForgotError('');
                  setForgotLoading(true);
                  try {
                    await api.resetPassword(forgotEmail, resetCode, resetNewPass);
                    setEmail(forgotEmail);
                    setPassword('');
                    setShowForgotModal(false);
                    setError('');
                  } catch (err) {
                    setForgotError(err instanceof Error ? err.message : 'Failed to reset password');
                  } finally {
                    setForgotLoading(false);
                  }
                }}
              >
                {forgotNotice && (
                  <div style={{ padding: '9px 12px', borderRadius: 8, background: 'rgba(79,70,229,0.1)', color: 'var(--brand-primary)', fontSize: 12.5, fontWeight: 600 }}>
                    {forgotNotice}
                  </div>
                )}
                {forgotError && (
                  <div style={{ padding: '8px 12px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', color: 'var(--danger)', fontSize: 12.5 }}>
                    {forgotError}
                  </div>
                )}
                <div>
                  <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>6-Digit Reset Code</label>
                  <input
                    className="input"
                    required
                    placeholder="Enter 6-digit code"
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 5 }}>New Password</label>
                  <input
                    className="input"
                    type="password"
                    required
                    minLength={6}
                    placeholder="At least 6 characters"
                    value={resetNewPass}
                    onChange={(e) => setResetNewPass(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setForgotStep('request')}>
                    Back
                  </button>
                  <button className="btn btn-primary" type="submit" disabled={loading} style={{ flex: 1 }}>
                    {loading ? 'Updating...' : 'Reset Password'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
