import React, { useEffect, useState } from 'react';
import { UserPlus, Phone, Video, MessageSquare, Check, X, ShieldBan, Search, ArrowLeft } from 'lucide-react';
import { Avatar } from './Avatar';
import { api } from '../services/api';
import type { User } from '../types';

interface Props {
  currentUser: User;
  onStartChat: (userId: string) => void;
  onStartCall: (targetIds: string[], type: 'audio' | 'video') => void;
}

export const ContactsView: React.FC<Props> = ({ currentUser, onStartChat, onStartCall }) => {
  const [contacts, setContacts] = useState<any[]>([]);
  const [pending, setPending] = useState<any[]>([]);
  const [blocked, setBlocked] = useState<any[]>([]);
  const [directory, setDirectory] = useState<User[]>([]);
  const [search, setSearch] = useState('');
  const [selectedContact, setSelectedContact] = useState<any | null>(null);
  const [groupFilter, setGroupFilter] = useState('All');

  const load = async () => {
    const [cRes, uRes] = await Promise.all([api.getContacts(), api.getAllUsers()]);
    setContacts(cRes.contacts);
    setPending(cRes.pendingIncoming);
    setBlocked(cRes.blocked);
    setDirectory(uRes.users.filter((u: User) => u.id !== currentUser.id));
  };

  useEffect(() => {
    load();
  }, []);

  const groups = ['All', ...Array.from(new Set(contacts.map((c) => c.group_name)))];
  const visibleContacts = contacts.filter(
    (c) =>
      (groupFilter === 'All' || c.group_name === groupFilter) &&
      (c.name.toLowerCase().includes(search.toLowerCase()) || c.email.toLowerCase().includes(search.toLowerCase()))
  );

  const nonContacts = directory.filter((u) => !contacts.some((c) => c.id === u.id));

  return (
    <div className={`workspace-body ${selectedContact ? 'has-selection' : 'no-selection'}`}>
      <div className="middle-pane">
        <div className="pane-header">
          <h2>Contacts</h2>
          <span className="badge">{contacts.length}</span>
        </div>

        <div className="pane-search">
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-muted)' }} />
            <input
              className="input"
              placeholder="Search contacts..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingLeft: 30, paddingTop: 8, paddingBottom: 8, fontSize: 13 }}
            />
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {groups.map((g) => (
              <button
                key={g}
                className={`btn btn-sm ${groupFilter === g ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setGroupFilter(g)}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="pane-list">
          {visibleContacts.map((c) => (
            <button
              key={c.id}
              className={`list-item ${selectedContact?.id === c.id ? 'list-item--active' : ''}`}
              onClick={() => setSelectedContact(c)}
            >
              <Avatar name={c.name} color={c.avatar_color} size={38} status={c.status} showPresence />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600 }}>{c.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{c.custom_status || c.title}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="main-pane" style={{ padding: 24, overflowY: 'auto', gap: 20 }}>
        {pending.length > 0 && (
          <div className="card" style={{ padding: 16 }}>
            <h3 style={{ fontSize: 15, marginBottom: 12 }}>Pending Contact Invitations ({pending.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {pending.map((p) => (
                <div key={p.contact_record_id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar name={p.name} color={p.avatar_color} size={34} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{p.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{p.email}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        await api.respondContactRequest(p.contact_record_id, 'accept');
                        load();
                      }}
                    >
                      <Check size={14} /> Accept
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={async () => {
                        await api.respondContactRequest(p.contact_record_id, 'reject');
                        load();
                      }}
                    >
                      <X size={14} /> Decline
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {selectedContact ? (
          <div className="card" style={{ padding: 24, maxWidth: 640 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-icon mobile-back-btn"
                onClick={() => setSelectedContact(null)}
                title="Back to contacts"
              >
                <ArrowLeft size={18} />
              </button>
              <Avatar name={selectedContact.name} color={selectedContact.avatar_color} size={64} status={selectedContact.status} showPresence />
              <div>
                <h2 style={{ fontSize: 22 }}>{selectedContact.name}</h2>
                <div style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
                  {selectedContact.title} • {selectedContact.department}
                </div>
                <div style={{ fontSize: 13, color: 'var(--brand-primary)', marginTop: 4 }}>
                  {selectedContact.custom_status || `Status: ${selectedContact.status}`}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 20 }}>
              <button className="btn btn-primary" onClick={() => onStartChat(selectedContact.id)}>
                <MessageSquare size={16} /> Message
              </button>
              <button className="btn btn-secondary" onClick={() => onStartCall([selectedContact.id], 'audio')}>
                <Phone size={16} /> Audio Call
              </button>
              <button className="btn btn-secondary" onClick={() => onStartCall([selectedContact.id], 'video')}>
                <Video size={16} /> Video Call
              </button>
              <button
                className="btn btn-danger"
                onClick={async () => {
                  await api.blockUser(selectedContact.id);
                  load();
                }}
              >
                <ShieldBan size={16} /> Block User
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, fontSize: 13.5 }}>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Email</div>
                <div style={{ fontWeight: 500 }}>{selectedContact.email}</div>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>Contact Group</div>
                <select
                  className="select"
                  value={selectedContact.group_name}
                  onChange={async (e) => {
                    await api.updateContactGroup(selectedContact.id, e.target.value);
                    load();
                  }}
                  style={{ marginTop: 4, padding: '6px 10px' }}
                >
                  {['Favorites', 'Engineering', 'Product', 'AI Labs', 'General'].map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ) : (
          <div className="card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 15, marginBottom: 12 }}>People Directory — Add Contacts</h3>
            {nonContacts.length === 0 ? (
              <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
                {contacts.length === 0
                  ? 'No other workspace members found yet.'
                  : 'All workspace members are already in your contacts! Select anyone on the left to view their profile.'}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                {nonContacts.map((u) => (
                  <div key={u.id} className="card" style={{ padding: 14, display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar name={u.name} color={u.avatar_color} size={38} status={u.status} showPresence />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>{u.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{u.title}</div>
                    </div>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        await api.sendContactRequest(u.id);
                        load();
                      }}
                    >
                      <UserPlus size={14} /> Add
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {blocked.length > 0 && (
          <div className="card" style={{ padding: 16, maxWidth: 640 }}>
            <h4 style={{ fontSize: 14, marginBottom: 10 }}>Blocked Users</h4>
            {blocked.map((b) => (
              <div key={b.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0' }}>
                <span style={{ fontSize: 13.5 }}>{b.name} ({b.email})</span>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    await api.unblockUser(b.blocked_id);
                    load();
                  }}
                >
                  Unblock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
