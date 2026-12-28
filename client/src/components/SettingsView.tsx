import React, { useEffect, useState } from 'react';
import { Sun, Moon, Shield, Bell, Key, Laptop, Save } from 'lucide-react';
import { api } from '../services/api';
import type { User } from '../types';

interface Props {
  user: User;
  onUserUpdated: (u: User) => void;
}

export const SettingsView: React.FC<Props> = ({ user, onUserUpdated }) => {
  const [name, setName] = useState(user.name);
  const [title, setTitle] = useState(user.title);
  const [department, setDepartment] = useState(user.department);
  const [sessions, setSessions] = useState<any[]>([]);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const [notifPrefs, setNotifPrefs] = useState(
    user.notification_prefs || {
      messages: true,
      calls: true,
      meetings: true,
      mentions: true,
      files: true,
      sound: true,
      dnd: false,
    }
  );

  const [privacyPrefs, setPrivacyPrefs] = useState(
    user.privacy_prefs || {
      showReadReceipts: true,
      showTyping: true,
      showLastSeen: true,
      allowCallsFrom: 'everyone' as const,
    }
  );

  useEffect(() => {
    api.getSessions().then((r) => setSessions(r.sessions));
  }, []);

  const flash = (msg: string) => {
    setSavedMsg(msg);
    setTimeout(() => setSavedMsg(''), 2500);
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.updateProfile({ name, title, department });
    onUserUpdated(res.user);
    flash('Profile saved');
  };

  const savePrefs = async (nextNotif = notifPrefs, nextPriv = privacyPrefs, nextTheme = user.theme) => {
    const res = await api.updatePreferences({
      notification_prefs: nextNotif,
      privacy_prefs: nextPriv,
      theme: nextTheme,
    });
    onUserUpdated(res.user);
    flash('Preferences updated');
  };

  return (
    <div className="main-pane" style={{ padding: 24, overflowY: 'auto', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2 style={{ fontSize: 22 }}>Settings</h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Manage your profile, appearance, notifications, privacy, and active sessions
          </p>
        </div>
        {savedMsg && (
          <span className="badge" style={{ background: 'var(--success)', padding: '6px 12px', height: 'auto' }}>
            {savedMsg}
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18 }}>
        {/* Profile */}
        <form onSubmit={saveProfile} className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ fontSize: 16 }}>Profile Information</h3>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Full Name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Job Title</label>
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Department</label>
            <input className="input" value={department} onChange={(e) => setDepartment(e.target.value)} />
          </div>
          <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>
            <Save size={14} /> Save Profile
          </button>
        </form>

        {/* Appearance & Notifications */}
        <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={16} /> Appearance & Notifications
          </h3>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              className={`btn btn-sm ${user.theme === 'light' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => savePrefs(notifPrefs, privacyPrefs, 'light')}
            >
              <Sun size={14} /> Light Theme
            </button>
            <button
              className={`btn btn-sm ${user.theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => savePrefs(notifPrefs, privacyPrefs, 'dark')}
            >
              <Moon size={14} /> Dark Theme
            </button>
          </div>

          {(
            [
              ['messages', 'New message alerts'],
              ['calls', 'Incoming call ringtone'],
              ['meetings', 'Meeting reminders'],
              ['mentions', '@Mention alerts'],
              ['files', 'File sharing alerts'],
              ['dnd', 'Do Not Disturb (Mute all)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13.5 }}>
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(notifPrefs[key])}
                onChange={(e) => {
                  const next = { ...notifPrefs, [key]: e.target.checked };
                  setNotifPrefs(next);
                  savePrefs(next, privacyPrefs);
                }}
              />
            </label>
          ))}
        </div>

        {/* Privacy & Security */}
        <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={16} /> Privacy & Call Permissions
          </h3>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13.5 }}>
            <span>Show read receipts</span>
            <input
              type="checkbox"
              checked={privacyPrefs.showReadReceipts}
              onChange={(e) => {
                const next = { ...privacyPrefs, showReadReceipts: e.target.checked };
                setPrivacyPrefs(next);
                savePrefs(notifPrefs, next);
              }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13.5 }}>
            <span>Show typing indicators</span>
            <input
              type="checkbox"
              checked={privacyPrefs.showTyping}
              onChange={(e) => {
                const next = { ...privacyPrefs, showTyping: e.target.checked };
                setPrivacyPrefs(next);
                savePrefs(notifPrefs, next);
              }}
            />
          </label>
          <div>
            <label style={{ fontSize: 12.5, fontWeight: 600 }}>Allow calls from</label>
            <select
              className="select"
              value={privacyPrefs.allowCallsFrom}
              onChange={(e) => {
                const next = { ...privacyPrefs, allowCallsFrom: e.target.value as 'everyone' | 'contacts' };
                setPrivacyPrefs(next);
                savePrefs(notifPrefs, next);
              }}
              style={{ marginTop: 4 }}
            >
              <option value="everyone">Everyone in workspace</option>
              <option value="contacts">Contacts only</option>
            </select>
          </div>
        </div>

        {/* Password & Active Sessions */}
        <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Key size={16} /> Security & Sessions
          </h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              type="password"
              placeholder="Current password"
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
            />
            <input
              className="input"
              type="password"
              placeholder="New password"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
            />
            <button
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                await api.updatePassword(curPw, newPw);
                setCurPw('');
                setNewPw('');
                flash('Password changed');
              }}
            >
              Update
            </button>
          </div>

          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)', marginTop: 6 }}>
            Active Sessions ({sessions.length})
          </div>
          {sessions.map((s) => (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5, padding: '6px 0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <Laptop size={15} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>
                  {s.device_info} {s.current ? '(Current)' : ''}
                </span>
              </div>
              {!s.current && (
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    await api.revokeSession(s.id);
                    api.getSessions().then((r) => setSessions(r.sessions));
                  }}
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
