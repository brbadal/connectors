import React from 'react';
import {
  ArrowRight,
  Video,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Users,
  Monitor,
  Smartphone,
  Globe,
  Lock,
  CheckCircle2,
  Calendar,
  Zap,
} from 'lucide-react';
import { ConnectorsLogo } from './ConnectorsLogo';

interface Props {
  onSignIn: () => void;
  onSignUp: () => void;
  onDemo: () => void;
}

const MARQUEE_ITEMS = [
  'Live AI Speech-to-Text Transcription',
  'AI Meeting Assistant & Ask AI Q&A',
  'HD WebRTC Audio, Video & Screen Share',
  'Group Catch-Up Summary (Docs, Links, Tickets)',
  'End-to-End Encrypted DMs & Transcripts',
  'Multi-File Drag & Drop + Media Gallery',
  'Public & Private Team Channels',
  'Searchable AI Meeting History',
];

export const LandingPage: React.FC<Props> = ({ onSignIn, onSignUp, onDemo }) => {
  return (
    <div
      style={{
        height: '100vh',
        width: '100vw',
        overflowY: 'auto',
        overflowX: 'hidden',
        background: 'var(--bg-app)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Top Navbar */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 30,
          background: 'rgba(255, 255, 255, 0.84)',
          backdropFilter: 'blur(14px)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            padding: '14px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <ConnectorsLogo size={34} lightText={false} />

          <nav style={{ display: 'flex', alignItems: 'center', gap: 26, fontSize: 14, fontWeight: 500, color: 'var(--text-secondary)' }}>
            <a href="#features" style={{ color: 'inherit', textDecoration: 'none' }}>Features</a>
            <a href="#platforms" style={{ color: 'inherit', textDecoration: 'none' }}>Desktop & Mobile</a>
            <a href="#security" style={{ color: 'inherit', textDecoration: 'none' }}>Security</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button className="btn btn-ghost" onClick={onSignIn}>
              Sign in
            </button>
            <button className="btn btn-primary" onClick={onSignUp}>
              Get started free
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section with Animated Gradient Orbs */}
      <section
        style={{
          position: 'relative',
          overflow: 'hidden',
          background: '#F8FAFC',
          borderBottom: '1px solid var(--border-subtle)',
          padding: '72px 24px 80px',
        }}
      >
        {/* Ambient Glowing Orbs */}
        <div
          aria-hidden="true"
          className="float-card"
          style={{
            position: 'absolute',
            top: -90,
            right: -60,
            width: 380,
            height: 380,
            borderRadius: '50%',
            background: 'rgba(79,70,229,0.06)',
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          className="float-badge"
          style={{
            position: 'absolute',
            bottom: -100,
            left: -80,
            width: 360,
            height: 360,
            borderRadius: '50%',
            background: 'rgba(6,182,212,0.06)',
            pointerEvents: 'none',
          }}
        />

        <div
          style={{
            position: 'relative',
            maxWidth: 1200,
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: 48,
            alignItems: 'center',
          }}
        >
          <div>
            <div
              className="anim-reveal"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 14px',
                borderRadius: 999,
                background: 'rgba(79, 70, 229, 0.1)',
                border: '1px solid rgba(79, 70, 229, 0.2)',
                color: 'var(--brand-primary)',
                fontSize: 13,
                fontWeight: 700,
                marginBottom: 18,
              }}
            >
              <Zap size={14} /> Free for teams & personal collaboration
            </div>

            <h1
              className="anim-reveal anim-delay-1"
              style={{
                fontSize: 'clamp(36px, 4.6vw, 54px)',
                lineHeight: 1.08,
                fontWeight: 800,
                color: '#0F172A',
                marginBottom: 18,
              }}
            >
              More ways to{' '}
              <span
                style={{
                  color: '#2B6CB0',
                }}
              >
                connect, meet, and ship
              </span>{' '}
              together.
            </h1>

            <p
              className="anim-reveal anim-delay-2"
              style={{ fontSize: 17, lineHeight: 1.6, color: '#475569', marginBottom: 28, maxWidth: 520 }}
            >
              Meet <strong>Connectors</strong> — the fast, unified workspace for HD WebRTC video calls,
              end-to-end encrypted messaging, team channels, file sharing, and AI meeting notes.
            </p>

            <div className="anim-reveal anim-delay-3" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
              <button className="btn btn-primary" onClick={onSignUp} style={{ padding: '12px 24px', fontSize: 15 }}>
                Start on Web for free <ArrowRight size={17} />
              </button>
              <button className="btn btn-secondary" onClick={onSignIn} style={{ padding: '12px 20px', fontSize: 15 }}>
                Sign in
              </button>
              <button className="btn btn-ghost" onClick={onDemo} style={{ padding: '12px 16px', fontSize: 14.5, color: 'var(--brand-primary)' }}>
                <Sparkles size={15} /> Try Live Demo
              </button>
            </div>

            <div className="anim-reveal anim-delay-3" style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 13, color: '#475569' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={15} color="var(--success)" /> WebRTC HD Video & Screen Share
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={15} color="var(--success)" /> E2EE Encrypted Chat
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={15} color="var(--success)" /> No credit card required
              </span>
            </div>
          </div>

          {/* Floating Animated Product Preview Card */}
          <div style={{ position: 'relative' }}>
            <div
              className="card float-card"
              style={{
                padding: 20,
                borderRadius: 22,
                boxShadow: 'none',
                background: '#0F172A',
                color: '#FFFFFF',
                border: '1px solid rgba(255,255,255,0.14)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="live-pulse-dot" />
                  <span style={{ fontWeight: 700, fontSize: 14 }}>Product Launch Sync</span>
                </div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '3px 10px',
                    borderRadius: 999,
                    background: 'rgba(16, 185, 129, 0.18)',
                    color: '#34D399',
                    fontSize: 11.5,
                    fontWeight: 700,
                  }}
                >
                  <Lock size={11} /> E2EE Active
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                {[
                  { name: 'Alex Rivera', role: 'Product Lead', color: '#2B6CB0', initials: 'AR', speaking: true },
                  { name: 'Maya Lin', role: 'Design Engineer', color: '#06B6D4', initials: 'ML', speaking: false },
                ].map((p) => (
                  <div
                    key={p.name}
                    style={{
                      background: '#1E293B',
                      borderRadius: 14,
                      padding: '26px 16px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 10,
                      border: p.speaking ? '1.5px solid rgba(34, 211, 238, 0.6)' : '1px solid rgba(255,255,255,0.06)',
                    }}
                  >
                    <div
                      style={{
                        width: 54,
                        height: 54,
                        borderRadius: '50%',
                        background: p.color,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: 18,
                      }}
                    >
                      {p.initials}
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
                        {p.name}
                        {p.speaking && (
                          <span className="wave-bars" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                            <span />
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: '#94A3B8' }}>{p.role}</div>
                    </div>
                  </div>
                ))}
              </div>

              <div
                style={{
                  background: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid rgba(52, 211, 153, 0.25)',
                  borderRadius: 10,
                  padding: '10px 14px',
                  fontSize: 12.5,
                  color: '#E2E8F0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#6EE7B7', fontWeight: 700, fontSize: 11.5 }}>● Live Transcript &amp; AI Assistant</span>
                  <span style={{ color: '#93C5FD', fontWeight: 700, fontSize: 11 }}>Ask AI Ready</span>
                </div>
                <div>“10:32 AM – Alex: Let’s finalize the WordPress launch checklist by Friday.”</div>
              </div>
            </div>

            {/* Floating Glassmorphic Pill */}
            <div
              className="float-badge"
              style={{
                position: 'absolute',
                bottom: -18,
                left: -16,
                background: 'rgba(255, 255, 255, 0.92)',
                backdropFilter: 'blur(10px)',
                color: '#0F172A',
                padding: '10px 14px',
                borderRadius: 14,
                boxShadow: 'none',
                border: '1px solid rgba(226, 232, 240, 0.9)',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              <span style={{ fontSize: 18 }}>🚀</span>
              <div>
                <div>@Alex Rivera mentioned you</div>
                <div style={{ fontSize: 11, color: '#64748B', fontWeight: 500 }}>Just now • #launch-war-room</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trending Infinite Marquee Strip */}
      <div
        style={{
          overflow: 'hidden',
          background: '#0F172A',
          color: '#E2E8F0',
          padding: '12px 0',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <div className="marquee-track">
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
            <div
              key={idx}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 12,
                padding: '0 24px',
                fontSize: 13,
                fontWeight: 600,
                whiteSpace: 'nowrap',
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#22D3EE' }} />
              {item}
            </div>
          ))}
        </div>
      </div>

      {/* Trendy SaaS Bento Features Section */}
      <section id="features" style={{ maxWidth: 1200, margin: '0 auto', padding: '72px 24px' }}>
        <div style={{ textAlign: 'center', maxWidth: 680, margin: '0 auto 44px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 12px',
              borderRadius: 999,
              background: 'var(--brand-soft)',
              color: 'var(--brand-primary)',
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              marginBottom: 12,
            }}
          >
            <Sparkles size={13} /> Built for modern teams
          </div>
          <h2 style={{ fontSize: 'clamp(28px, 3.6vw, 38px)', fontWeight: 800, marginBottom: 12, letterSpacing: '-0.02em' }}>
            Everything your team needs in one place
          </h2>
          <p style={{ fontSize: 15.5, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            Simple like Skype, organized like Teams, and fast like Slack — now with built-in AI Meeting Intelligence.
          </p>
        </div>

        {/* Top Featured Bento Row (2 Wide Interactive Preview Cards) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 20, marginBottom: 20 }}>
          {/* Bento Card 1: Dark Contrast AI Assistant */}
          <div
            className="card landing-hover-card"
            style={{
              padding: 26,
              borderRadius: 20,
              background: '#0F172A',
              color: '#FFFFFF',
              border: '1px solid #1E293B',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 18,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: 'rgba(43, 108, 176, 0.28)',
                    color: '#93C5FD',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Sparkles size={22} />
                </div>
                <span style={{ fontSize: 11.5, fontWeight: 700, padding: '4px 10px', borderRadius: 999, background: 'rgba(147, 197, 253, 0.14)', color: '#93C5FD' }}>
                  Summary • Actions • Ask AI
                </span>
              </div>
              <h3 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>AI Meeting Assistant &amp; Q&amp;A</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#94A3B8' }}>
                Auto-extracts summaries, action items with deadlines, and key decisions — plus Ask AI Q&amp;A with clickable transcript citations.
              </p>
            </div>

            {/* Mini UI Preview */}
            <div style={{ background: '#1E293B', borderRadius: 12, padding: 14, border: '1px solid rgba(255,255,255,0.08)', fontSize: 12.5 }}>
              <div style={{ color: '#93C5FD', fontWeight: 700, marginBottom: 6 }}>Ask AI: “What decisions were made?”</div>
              <div style={{ color: '#E2E8F0', lineHeight: 1.45, marginBottom: 8 }}>
                • Finalize the WordPress homepage redesign by Friday.
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, background: 'rgba(43, 108, 176, 0.35)', color: '#BFDBFE' }}>
                  10:32 AM • Alex
                </span>
                <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, background: 'rgba(16, 185, 129, 0.2)', color: '#6EE7B7' }}>
                  Action Saved
                </span>
              </div>
            </div>
          </div>

          {/* Bento Card 2: Steel Blue Tinted Live Transcript & Recording */}
          <div
            className="card landing-hover-card"
            style={{
              padding: 26,
              borderRadius: 20,
              background: '#F0F6FC',
              border: '1px solid #BFDBFE',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 18,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: '#2B6CB0',
                    color: '#FFFFFF',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Monitor size={22} />
                </div>
                <span style={{ fontSize: 11.5, fontWeight: 700, padding: '4px 10px', borderRadius: 999, background: '#DCFCE7', color: '#15803D' }}>
                  ● Live • Multi-Language
                </span>
              </div>
              <h3 style={{ fontSize: 20, fontWeight: 800, color: '#0F172A', marginBottom: 8 }}>Live Transcript &amp; Call Recording</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#475569' }}>
                Real-time speaker-identified speech-to-text with participant consent, mixed audio/video/screen recording, and instant .txt + .webm downloads.
              </p>
            </div>

            {/* Mini UI Preview */}
            <div style={{ background: '#FFFFFF', borderRadius: 12, padding: 14, border: '1px solid #DBEAFE', fontSize: 12.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontWeight: 700, color: '#2B6CB0' }}>10:33 AM – Maya Lin</span>
                <span style={{ fontSize: 11, color: '#64748B', fontWeight: 600 }}>English (US)</span>
              </div>
              <div style={{ color: '#1E293B', marginBottom: 8 }}>
                “I’ll complete the responsive layout tomorrow and share the staging link.”
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, background: '#EFF6FF', color: '#2B6CB0', fontWeight: 600 }}>
                  ↓ Transcript (.txt)
                </span>
                <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 6, background: '#EFF6FF', color: '#2B6CB0', fontWeight: 600 }}>
                  ↓ Recording (.webm)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 4-Card Feature Grid with Tags */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18 }}>
          {[
            {
              icon: MessageSquare,
              title: 'Rich Chat & Group Catch-Up',
              desc: '1:1 E2EE DMs, group chats, @mentions, drag-drop upload progress bars, and Group Catch-Up Summary for docs, links, notes & DD tickets.',
              tags: ['E2EE DMs', 'Catch-Up Summary', 'Links & Docs'],
            },
            {
              icon: Video,
              title: 'HD WebRTC Calls & Screen Share',
              desc: '1:1 and group audio/video calls, instant & scheduled meetings, floating minimize bar, Rejoin, and live participant invites.',
              tags: ['1:1 & Group', 'Minimize Bar', 'Rejoin'],
            },
            {
              icon: Users,
              title: 'Teams, Channels & Media Gallery',
              desc: 'Public & private channels, announcements, pinned links, and a full-screen Teams-style photo gallery with zoom and arrow-key navigation.',
              tags: ['Channels', 'Media Gallery', 'Pinned Links'],
            },
            {
              icon: ShieldCheck,
              title: 'Encrypted History & Privacy',
              desc: 'AES-256-GCM encrypted meeting transcripts, searchable AI Meeting History, task tracking, Markdown export, and retention controls.',
              tags: ['AES-256-GCM', 'Meeting History', 'Consent'],
            },
          ].map((f) => (
            <div
              key={f.title}
              className="card landing-hover-card"
              style={{
                padding: 22,
                borderRadius: 16,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 14,
                borderTop: '3px solid #2B6CB0',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 11,
                    background: 'var(--brand-soft)',
                    color: 'var(--brand-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <f.icon size={20} />
                </div>
                <h3 style={{ fontSize: 16.5, fontWeight: 700 }}>{f.title}</h3>
                <p style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--text-secondary)' }}>{f.desc}</p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {f.tags.map((t) => (
                  <span
                    key={t}
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    {t}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Web, Desktop & Mobile Roadmap Section */}
      <section
        id="platforms"
        style={{
          background: 'var(--bg-surface)',
          borderTop: '1px solid var(--border-subtle)',
          borderBottom: '1px solid var(--border-subtle)',
          padding: '64px 24px',
        }}
      >
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', maxWidth: 620, margin: '0 auto 40px' }}>
            <h2 style={{ fontSize: 30, fontWeight: 800, marginBottom: 10 }}>Use Connectors across every device</h2>
            <p style={{ fontSize: 15, color: 'var(--text-secondary)' }}>
              Start instantly in your browser today—native Desktop and Mobile apps are on our roadmap.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
            <div className="card landing-hover-card" style={{ padding: 24, borderColor: 'var(--brand-primary)', borderWidth: 1.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Globe size={26} color="var(--brand-primary)" />
                <span className="badge" style={{ background: 'var(--success)', color: '#fff', gap: 6 }}>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#fff' }} />
                  Available Now
                </span>
              </div>
              <h3 style={{ fontSize: 18, marginBottom: 8 }}>Connectors for Web</h3>
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
                Full messaging, WebRTC calling, teams, files, and AI tools directly in Chrome, Edge, Safari, or Firefox.
              </p>
              <button className="btn btn-primary btn-sm" onClick={onSignUp}>
                Open Web App <ArrowRight size={14} />
              </button>
            </div>

            <div className="card landing-hover-card" style={{ padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Monitor size={26} color="var(--brand-secondary)" />
                <span className="badge" style={{ background: 'var(--brand-soft)', color: 'var(--brand-primary)' }}>
                  Coming Soon
                </span>
              </div>
              <h3 style={{ fontSize: 18, marginBottom: 8 }}>Desktop App (Windows & macOS)</h3>
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                Dedicated native desktop client with system tray presence, global push-to-talk shortcuts, and background notifications.
              </p>
            </div>

            <div className="card landing-hover-card" style={{ padding: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Smartphone size={26} color="var(--brand-secondary)" />
                <span className="badge" style={{ background: 'var(--brand-soft)', color: 'var(--brand-primary)' }}>
                  Coming Soon
                </span>
              </div>
              <h3 style={{ fontSize: 18, marginBottom: 8 }}>Mobile App (iOS & Android)</h3>
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                Stay connected on the go with push notifications, mobile voice notes, and seamless call handoff.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Security Banner */}
      <section id="security" style={{ maxWidth: 1200, margin: '0 auto', padding: '56px 24px' }}>
        <div
          className="card"
          style={{
            padding: '36px 32px',
            background: '#0F172A',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 24,
          }}
        >
          <div style={{ maxWidth: 640 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#67E8F9', fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
              <ShieldCheck size={16} /> Privacy & Security First
            </div>
            <h2 style={{ fontSize: 26, marginBottom: 8 }}>End-to-end encrypted conversations</h2>
            <p style={{ fontSize: 14.5, color: '#CBD5E1', lineHeight: 1.55 }}>
              Private chats use client-side ECDH P-256 + AES-256-GCM encryption, WebRTC calls are secured with DTLS-SRTP,
              and you stay in control with active session management and user blocking.
            </p>
          </div>
          <button className="btn btn-primary" onClick={onSignUp} style={{ padding: '12px 24px', fontSize: 15 }}>
            Create Free Account <ArrowRight size={16} />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer
        style={{
          borderTop: '1px solid var(--border-subtle)',
          padding: '24px',
          textAlign: 'center',
          fontSize: 13,
          color: 'var(--text-muted)',
        }}
      >
        © {new Date().getFullYear()} Connectors • Built for seamless team communication across Web, Desktop & Mobile.
      </footer>
    </div>
  );
};
