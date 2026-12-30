import React, { useEffect, useState } from 'react';
import { Video, Plus, Copy, Check, Calendar as CalIcon, Clock, X } from 'lucide-react';
import { api } from '../services/api';
import { MeetingHistoryPanel } from './MeetingHistoryPanel';
import type { Meeting, User } from '../types';

interface Props {
  mode: 'meetings' | 'calendar';
  currentUser: User;
  allUsers: User[];
  onJoinMeeting: (meeting: { title: string; meetingCode: string }) => void;
}

export const MeetingsCalendarView: React.FC<Props> = ({ mode, currentUser, allUsers, onJoinMeeting }) => {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [calView, setCalView] = useState<'day' | 'week' | 'month'>('week');
  const [showSchedule, setShowSchedule] = useState(false);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [startTime, setStartTime] = useState(() => new Date(Date.now() + 3600000).toISOString().slice(0, 16));
  const [recurrence, setRecurrence] = useState('none');
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const load = async () => {
    const res = await api.getMeetings();
    setMeetings(res.meetings);
  };

  useEffect(() => {
    load();
  }, []);

  const startInstantMeeting = async () => {
    const res = await api.createMeeting({ title: `${currentUser.name}'s Instant Meeting`, instant: true });
    await load();
    onJoinMeeting({ title: `${currentUser.name}'s Instant Meeting`, meetingCode: res.meeting_code });
  };

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await api.createMeeting({
      title,
      description: desc,
      startTime: new Date(startTime).toISOString(),
      recurrence,
      participantIds: selectedUsers,
    });
    setTitle('');
    setDesc('');
    setShowSchedule(false);
    load();
  };

  const upcoming = meetings.filter((m) => m.status !== 'ended');
  const past = meetings.filter((m) => m.status === 'ended');

  return (
    <div className="main-pane" style={{ padding: 24, overflowY: 'auto', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 22 }}>{mode === 'calendar' ? 'Calendar' : 'Meetings'}</h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
            {mode === 'calendar'
              ? 'View your daily, weekly, and monthly meeting schedule'
              : 'Launch instant HD WebRTC meetings or schedule recurring team syncs'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {mode === 'calendar' && (
            <div style={{ display: 'flex', gap: 4 }}>
              {(['day', 'week', 'month'] as const).map((v) => (
                <button
                  key={v}
                  className={`btn btn-sm ${calView === v ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setCalView(v)}
                  style={{ textTransform: 'capitalize' }}
                >
                  {v}
                </button>
              ))}
            </div>
          )}
          <button className="btn btn-secondary" onClick={() => setShowSchedule(true)}>
            <Plus size={16} /> Schedule Meeting
          </button>
          <button className="btn btn-primary" onClick={startInstantMeeting}>
            <Video size={16} /> Meet Now
          </button>
        </div>
      </div>

      {mode === 'calendar' && (
        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, fontWeight: 700 }}>
            <CalIcon size={17} color="var(--brand-primary)" />
            {calView.toUpperCase()} VIEW — {new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: calView === 'day' ? '1fr' : calView === 'week' ? 'repeat(7, 1fr)' : 'repeat(7, 1fr)',
              gap: 8,
            }}
          >
            {(calView === 'day'
              ? [0]
              : calView === 'week'
                ? [0, 1, 2, 3, 4, 5, 6]
                : Array.from({ length: 28 }, (_, i) => i)
            ).map((offset) => {
              const d = new Date();
              d.setDate(d.getDate() + offset);
              const dateStr = d.toDateString();
              const dayMtgs = meetings.filter((m) => new Date(m.start_time).toDateString() === dateStr);
              return (
                <div
                  key={offset}
                  style={{
                    minHeight: calView === 'month' ? 84 : 130,
                    padding: 8,
                    borderRadius: 8,
                    background: 'var(--bg-subtle)',
                    border: offset === 0 ? '1px solid var(--brand-primary)' : '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>
                    {d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}
                  </div>
                  {dayMtgs.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => onJoinMeeting({ title: m.title, meetingCode: m.meeting_code })}
                      style={{
                        fontSize: 11.5,
                        padding: '4px 6px',
                        borderRadius: 5,
                        background: 'var(--brand-primary)',
                        color: '#fff',
                        marginBottom: 4,
                        cursor: 'pointer',
                      }}
                    >
                      {new Date(m.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })} {m.title}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Upcoming Meetings */}
      <div>
        <h3 style={{ fontSize: 16, marginBottom: 12 }}>Upcoming & Active Meetings ({upcoming.length})</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 14 }}>
          {upcoming.map((m) => (
            <div key={m.id} className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15.5 }}>{m.title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                    <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    {new Date(m.start_time).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })} {m.recurrence !== 'none' ? `• Repeats ${m.recurrence}` : ''}
                  </div>
                </div>
                <span className="badge" style={{ background: m.status === 'active' ? 'var(--success)' : 'var(--brand-soft)', color: m.status === 'active' ? '#fff' : 'var(--brand-primary)' }}>
                  {m.status}
                </span>
              </div>

              {m.description && <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{m.description}</div>}

              <div style={{ display: 'flex', gap: 8, marginTop: 'auto', paddingTop: 6 }}>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => onJoinMeeting({ title: m.title, meetingCode: m.meeting_code })}
                >
                  <Video size={14} /> Join Meeting
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/?meeting=${m.meeting_code}`);
                    setCopiedCode(m.meeting_code);
                    setTimeout(() => setCopiedCode(null), 2000);
                  }}
                >
                  {copiedCode === m.meeting_code ? <Check size={14} /> : <Copy size={14} />}
                  {copiedCode === m.meeting_code ? 'Copied Link' : 'Copy Link'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* AI Meeting History & Intelligence */}
      {mode === 'meetings' && <MeetingHistoryPanel />}

      {/* Legacy Ended Meetings */}
      {past.length > 0 && (
        <div>
          <h3 style={{ fontSize: 16, marginBottom: 12 }}>Meeting History</h3>
          <div style={{ display: 'grid', gap: 10 }}>
            {past.map((m) => (
              <div key={m.id} className="card" style={{ padding: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{m.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>
                  {new Date(m.start_time).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })} • Host: {m.host?.name}
                </div>
                {m.notes && <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{m.notes}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Schedule Modal */}
      {showSchedule && (
        <div className="modal-backdrop" onClick={() => setShowSchedule(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Schedule Meeting</h3>
              <button className="btn-icon" onClick={() => setShowSchedule(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSchedule} className="modal-body">
              <input className="input" required placeholder="Meeting Title" value={title} onChange={(e) => setTitle(e.target.value)} />
              <textarea className="textarea" placeholder="Agenda / Description" value={desc} onChange={(e) => setDesc(e.target.value)} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Start Time</label>
                  <input className="input" type="datetime-local" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Recurrence</label>
                  <select className="select" value={recurrence} onChange={(e) => setRecurrence(e.target.value)}>
                    <option value="none">Does not repeat</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600 }}>Invite Participants</label>
                <input
                  className="input"
                  placeholder="Search participants..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  style={{ marginTop: 6, padding: '6px 10px', fontSize: 12.5 }}
                />
                <div style={{ maxHeight: 140, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                  {allUsers
                    .filter(
                      (u) =>
                        u.id !== currentUser.id &&
                        (u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
                          u.email.toLowerCase().includes(userSearch.toLowerCase()))
                    )
                    .map((u) => (
                      <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={selectedUsers.includes(u.id)}
                          onChange={() =>
                            setSelectedUsers((prev) =>
                              prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]
                            )
                          }
                        />
                        {u.name}
                      </label>
                    ))}
                </div>
              </div>
              <div className="modal-footer" style={{ padding: 0, borderTop: 'none', marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowSchedule(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
