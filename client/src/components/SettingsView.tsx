import React, { useEffect, useRef, useState } from 'react';
import { Sun, Moon, Shield, Bell, Key, Laptop, Save, Camera, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { Avatar } from './Avatar';
import type { User } from '../types';

interface Props {
  user: User;
  onUserUpdated: (u: User) => void;
  onAccountDeleted?: () => void;
}

function resizeImageToDataUrl(file: File, maxSize = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Canvas not available'));
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not load image'));
    };
    img.src = objectUrl;
  });
}

export const SettingsView: React.FC<Props> = ({ user, onUserUpdated, onAccountDeleted }) => {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [title, setTitle] = useState(user.title);
  const [department, setDepartment] = useState(user.department);
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url || '');
  const [sessions, setSessions] = useState<any[]>([]);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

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
    setName(user.name);
    setEmail(user.email);
    setTitle(user.title);
    setDepartment(user.department);
    setAvatarUrl(user.avatar_url || '');
  }, [user.id]);

  useEffect(() => {
    api.getSessions().then((r) => setSessions(r.sessions));
  }, []);

  const flash = (msg: string) => {
    setErrorMsg('');
    setSavedMsg(msg);
    setTimeout(() => setSavedMsg(''), 2500);
  };

  const flashError = (msg: string) => {
    setSavedMsg('');
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(''), 3500);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setAvatarUrl(dataUrl);
      const res = await api.updateProfile({ avatar_url: dataUrl });
      onUserUpdated(res.user);
      flash('Profile photo updated');
    } catch (err) {
      flashError(err instanceof Error ? err.message : 'Failed to update photo');
    }
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.updateProfile({ name, email, title, department, avatar_url: avatarUrl });
      onUserUpdated(res.user);
      flash('Profile saved');
    } catch (err) {
      flashError(err instanceof Error ? err.message : 'Failed to save profile');
    }
  };

  const savePrefs = async (nextNotif = notifPrefs, nextPriv = privacyPrefs, nextTheme = user.theme) => {
    document.documentElement.setAttribute('data-theme', nextTheme);
    onUserUpdated({ ...user, theme: nextTheme, notification_prefs: nextNotif, privacy_prefs: nextPriv });
    const res = await api.updatePreferences({
      notification_prefs: nextNotif,
      privacy_prefs: nextPriv,
      theme: nextTheme,
    });
    onUserUpdated(res.user);
    flash('Preferences updated');
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await api.deleteAccount();
      onAccountDeleted?.();
    } catch (err) {
      flashError(err instanceof Error ? err.message : 'Failed to delete account');
      setDeleting(false);
    }
  };

  return (
    <div className="main-pane" style={{ padding: 24, overflowY: 'auto', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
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
        {errorMsg && (
          <span className="badge" style={{ background: 'var(--danger)', padding: '6px 12px', height: 'auto' }}>
            {errorMsg}
          </span>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 18, alignItems: 'start' }}>
        {/* Profile */}
        <form onSubmit={saveProfile} className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ fontSize: 16 }}>Profile Information</h3>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, paddingBottom: 6 }}>
            <Avatar name={name || user.name} color={user.avatar_color} avatarUrl={avatarUrl} size={56} />
            <input ref={photoInputRef} type="file" accept="image/*" hidden onChange={handlePhotoChange} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => photoInputRef.current?.click()}
              >
                <Camera size={14} /> Change Photo
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: 'var(--danger)' }}
                  onClick={async () => {
                    setAvatarUrl('');
                    const res = await api.updateProfile({ avatar_url: '' });
                    onUserUpdated(res.user);
                    flash('Photo removed');
                  }}
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Full Name</label>
            <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Email Address</label>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600 }}>Job Title</label>
              <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600 }}>Department</label>
              <input className="input" value={department} onChange={(e) => setDepartment(e.target.value)} />
            </div>
          </div>
          <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start', marginTop: 4 }}>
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

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 10, marginTop: 2 }}>
            <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 6 }}>
              Notification Popup Position
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {(
                [
                  ['top-left', 'Top Left'],
                  ['top-right', 'Top Right'],
                  ['bottom-left', 'Bottom Left'],
                  ['bottom-right', 'Bottom Right'],
                ] as const
              ).map(([pos, label]) => {
                const active = (notifPrefs.popupPosition || 'bottom-right') === pos;
                return (
                  <button
                    key={pos}
                    type="button"
                    className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      const next = { ...notifPrefs, popupPosition: pos };
                      setNotifPrefs(next);
                      savePrefs(next, privacyPrefs);
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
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

        {/* Password, Active Sessions & Delete Account */}
        <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Key size={16} /> Security & Sessions
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8, alignItems: 'center' }}>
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
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                try {
                  await api.updatePassword(curPw, newPw);
                  setCurPw('');
                  setNewPw('');
                  flash('Password changed');
                } catch (err) {
                  flashError(err instanceof Error ? err.message : 'Failed to change password');
                }
              }}
            >
              Update
            </button>
          </div>

          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)', marginTop: 4 }}>
            Active Sessions ({sessions.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {sessions.map((s) => (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12.5, padding: '6px 0', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <Laptop size={15} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 220 }}>
                    {s.device_info} {s.current ? '(Current)' : ''}
                  </span>
                </div>
                {!s.current && (
                  <button
                    type="button"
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

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12, marginTop: 4 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--danger)', marginBottom: 4 }}>Danger Zone</div>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 10 }}>
              Permanently delete your account, profile, and active sessions.
            </p>
            {!confirmDelete ? (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={14} /> Delete Account
              </button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={deleting}
                  onClick={handleDeleteAccount}
                >
                  {deleting ? 'Deleting...' : 'Confirm Delete Forever'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
