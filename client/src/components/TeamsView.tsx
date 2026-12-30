import React, { useEffect, useState } from 'react';
import { Hash, Lock, Plus, Megaphone, MessageSquareReply, Users, Pin, Send, FolderOpen, X, Check, Edit3 } from 'lucide-react';
import { Avatar } from './Avatar';
import { api, getToken, resolveApiUrl } from '../services/api';
import { getSocket } from '../services/socket';
import type { Channel, Message, Team, User } from '../types';

interface Props {
  currentUser: User;
  allUsers: User[];
}

export const TeamsView: React.FC<Props> = ({ currentUser, allUsers }) => {
  const [teams, setTeams] = useState<Team[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [tab, setTab] = useState<'posts' | 'files' | 'members'>('posts');
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [isAnnouncement, setIsAnnouncement] = useState(false);

  // Thread drawer
  const [threadParent, setThreadParent] = useState<Message | null>(null);
  const [threadReplies, setThreadReplies] = useState<Message[]>([]);
  const [threadText, setThreadText] = useState('');

  // Modals
  const [showNewTeam, setShowNewTeam] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [teamDesc, setTeamDesc] = useState('');
  const [teamMemberIds, setTeamMemberIds] = useState<string[]>([]);
  const [teamMemberSearch, setTeamMemberSearch] = useState('');
  const [showNewChannel, setShowNewChannel] = useState(false);
  const [renamingTeamId, setRenamingTeamId] = useState<string | null>(null);
  const [renameTeamDraft, setRenameTeamDraft] = useState('');
  const [chName, setChName] = useState('');
  const [chType, setChType] = useState<'public' | 'private'>('public');

  const [channelFiles, setChannelFiles] = useState<any[]>([]);

  const loadTeams = async () => {
    const res = await api.getTeams();
    setTeams(res.teams);
    if (!activeTeamId && res.teams.length > 0) {
      setActiveTeamId(res.teams[0].id);
      if (res.teams[0].channels.length > 0) {
        setActiveChannelId(res.teams[0].channels[0].id);
      }
    }
  };

  useEffect(() => {
    loadTeams();
  }, []);

  const activeTeam = teams.find((t) => t.id === activeTeamId) || null;
  const activeChannel: Channel | null = activeTeam?.channels.find((c) => c.id === activeChannelId) || null;

  useEffect(() => {
    if (!activeChannelId) return;
    api.getChannelMessages(activeChannelId).then((r) => setMessages(r.messages));
    api.getFiles('').then((r) => setChannelFiles(r.files));

    const sock = getSocket();
    sock?.emit('channel:join', activeChannelId);
    const onMsg = (msg: Message) => {
      if (msg.channel_id === activeChannelId) {
        if (msg.thread_parent_id) {
          if (threadParent?.id === msg.thread_parent_id) {
            setThreadReplies((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          }
          setMessages((prev) =>
            prev.map((m) => (m.id === msg.thread_parent_id ? { ...m, threadCount: (m.threadCount || 0) + 1 } : m))
          );
        } else {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        }
      }
    };
    sock?.on('channel:message', onMsg);
    return () => {
      sock?.off('channel:message', onMsg);
    };
  }, [activeChannelId, threadParent?.id]);

  const openThread = async (msg: Message) => {
    if (!activeChannelId) return;
    setThreadParent(msg);
    const res = await api.getThread(activeChannelId, msg.id);
    setThreadReplies(res.replies);
  };

  const sendPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannelId || !text.trim()) return;
    await api.sendChannelMessage(activeChannelId, {
      content: text,
      type: isAnnouncement ? 'announcement' : 'text',
    });
    setText('');
    setIsAnnouncement(false);
  };

  const sendThreadReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannelId || !threadParent || !threadText.trim()) return;
    await api.sendChannelMessage(activeChannelId, {
      content: threadText,
      threadParentId: threadParent.id,
    });
    setThreadText('');
  };

  return (
    <div className="workspace-body">
      {/* Middle Pane: Teams & Channels */}
      <div className="middle-pane">
        <div className="pane-header">
          <h2>Teams</h2>
          <button className="btn btn-primary btn-sm" onClick={() => setShowNewTeam(true)}>
            <Plus size={14} /> Team
          </button>
        </div>

        <div className="pane-list">
          {teams.map((t) => (
            <div key={t.id} style={{ marginBottom: 10 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: t.id === activeTeamId ? 'var(--bg-subtle)' : 'transparent',
                  cursor: 'pointer',
                }}
                onClick={() => {
                  setActiveTeamId(t.id);
                  if (t.channels[0]) setActiveChannelId(t.channels[0].id);
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 1, minWidth: 0 }}>
                  <Avatar name={t.name} color={t.avatar_color} size={28} />
                  {renamingTeamId === t.id ? (
                    <input
                      autoFocus
                      className="input"
                      value={renameTeamDraft}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setRenameTeamDraft(e.target.value)}
                      onKeyDown={async (e) => {
                        if (e.key === 'Enter' && renameTeamDraft.trim()) {
                          await api.updateTeam(t.id, { name: renameTeamDraft });
                          setRenamingTeamId(null);
                          loadTeams();
                        } else if (e.key === 'Escape') {
                          setRenamingTeamId(null);
                        }
                      }}
                      style={{ padding: '3px 7px', fontSize: 13 }}
                    />
                  ) : (
                    <span style={{ fontWeight: 700, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {t.name}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <button
                    className="btn-icon"
                    style={{ width: 24, height: 24 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setRenamingTeamId(t.id);
                      setRenameTeamDraft(t.name);
                    }}
                    title="Rename Team"
                  >
                    <Edit3 size={12} />
                  </button>
                  <button
                    className="btn-icon"
                    style={{ width: 24, height: 24 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveTeamId(t.id);
                      setShowNewChannel(true);
                    }}
                    title="Add Channel"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              <div style={{ paddingLeft: 18, marginTop: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
                {t.channels.map((ch) => (
                  <button
                    key={ch.id}
                    className={`list-item ${ch.id === activeChannelId ? 'list-item--active' : ''}`}
                    style={{ padding: '7px 10px', gap: 8 }}
                    onClick={() => {
                      setActiveTeamId(t.id);
                      setActiveChannelId(ch.id);
                      setThreadParent(null);
                    }}
                  >
                    {ch.type === 'private' ? <Lock size={14} /> : <Hash size={14} />}
                    <span style={{ fontSize: 13, fontWeight: 500 }}>{ch.name}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Main Channel Workspace */}
      <div className="main-pane">
        {!activeChannel ? (
          <div style={{ margin: 'auto', color: 'var(--text-muted)' }}>Select or create a team channel</div>
        ) : (
          <>
            <div className="main-header">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 15.5 }}>
                  {activeChannel.type === 'private' ? <Lock size={16} /> : <Hash size={16} />}
                  {activeChannel.name}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{activeChannel.description}</div>
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                {(['posts', 'files', 'members'] as const).map((t) => (
                  <button
                    key={t}
                    className={`btn btn-sm ${tab === t ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setTab(t)}
                    style={{ textTransform: 'capitalize' }}
                  >
                    {t === 'files' && <FolderOpen size={13} />}
                    {t === 'members' && <Users size={13} />}
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {tab === 'posts' && (
              <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                  <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {messages.map((m) => (
                      <div
                        key={m.id}
                        className="card"
                        style={{
                          padding: 16,
                          borderLeft: m.type === 'announcement' ? '4px solid var(--brand-primary)' : undefined,
                          background: m.type === 'announcement' ? 'var(--brand-soft)' : 'var(--bg-surface)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                          <Avatar name={m.sender.name} color={m.sender.avatar_color} size={32} />
                          <div>
                            <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                              {m.sender.name}
                              {m.type === 'announcement' && (
                                <span
                                  style={{
                                    marginLeft: 8,
                                    fontSize: 11,
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    background: 'var(--brand-primary)',
                                    color: '#fff',
                                  }}
                                >
                                  Announcement
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              {new Date(m.created_at).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })}
                            </div>
                          </div>
                          {m.is_pinned && <Pin size={14} color="var(--brand-primary)" style={{ marginLeft: 'auto' }} />}
                        </div>

                        <div style={{ fontSize: 14, lineHeight: 1.5, marginBottom: 10 }}>{m.content}</div>

                        <div style={{ display: 'flex', gap: 8 }}>
                          <button className="btn btn-secondary btn-sm" onClick={() => openThread(m)}>
                            <MessageSquareReply size={14} />
                            {m.threadCount ? `${m.threadCount} replies` : 'Reply in thread'}
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => api.pinMessage(m.id)}>
                            <Pin size={13} /> {m.is_pinned ? 'Unpin' : 'Pin'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={sendPost}
                    style={{ padding: 16, background: 'var(--bg-surface)', borderTop: '1px solid var(--border-subtle)', display: 'flex', gap: 8 }}
                  >
                    <button
                      type="button"
                      className={`btn btn-sm ${isAnnouncement ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setIsAnnouncement((a) => !a)}
                      title="Post as Channel Announcement"
                    >
                      <Megaphone size={15} />
                    </button>
                    <input
                      className="input"
                      placeholder={`Post in #${activeChannel.name}...`}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
                      <Send size={15} /> Post
                    </button>
                  </form>
                </div>

                {/* Thread Drawer */}
                {threadParent && (
                  <div style={{ width: 320, background: 'var(--bg-surface)', borderLeft: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', padding: 16 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <h4 style={{ fontSize: 14.5 }}>Thread</h4>
                      <button className="btn-icon" onClick={() => setThreadParent(null)}>
                        <X size={16} />
                      </button>
                    </div>

                    <div className="card" style={{ padding: 10, marginBottom: 12, background: 'var(--bg-subtle)', fontSize: 13 }}>
                      <div style={{ fontWeight: 700 }}>{threadParent.sender.name}</div>
                      <div>{threadParent.content}</div>
                    </div>

                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {threadReplies.map((r) => (
                        <div key={r.id} style={{ display: 'flex', gap: 8 }}>
                          <Avatar name={r.sender.name} color={r.sender.avatar_color} size={26} />
                          <div style={{ fontSize: 13 }}>
                            <div style={{ fontWeight: 600 }}>{r.sender.name}</div>
                            <div>{r.content}</div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={sendThreadReply} style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                      <input
                        className="input"
                        placeholder="Reply..."
                        value={threadText}
                        onChange={(e) => setThreadText(e.target.value)}
                      />
                      <button type="submit" className="btn btn-primary btn-sm">
                        <Send size={14} />
                      </button>
                    </form>
                  </div>
                )}
              </div>
            )}

            {tab === 'files' && (
              <div style={{ padding: 24, overflowY: 'auto' }}>
                <h3 style={{ marginBottom: 12, fontSize: 16 }}>Shared Channel Files</h3>
                <div style={{ display: 'grid', gap: 10 }}>
                  {channelFiles.map((f) => (
                    <div key={f.id} className="card" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13.5 }}>{f.original_name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Uploaded by {f.uploader_name}</div>
                      </div>
                      <a className="btn btn-secondary btn-sm" href={resolveApiUrl(`/api/files/${f.id}/download?token=${getToken()}`)} target="_blank" rel="noreferrer">
                        Download
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'members' && activeTeam && (
              <div style={{ padding: 24, overflowY: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                  <h3 style={{ fontSize: 16 }}>Team Members ({activeTeam.members.length})</h3>
                  <select
                    className="select"
                    style={{ width: 220 }}
                    defaultValue=""
                    onChange={async (e) => {
                      if (!e.target.value) return;
                      await api.addTeamMember(activeTeam.id, e.target.value, 'member');
                      loadTeams();
                      e.target.value = '';
                    }}
                  >
                    <option value="">+ Invite member to team...</option>
                    {allUsers
                      .filter((u) => !activeTeam.members.some((m) => m.id === u.id))
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.department})
                        </option>
                      ))}
                  </select>
                </div>

                <div style={{ display: 'grid', gap: 10 }}>
                  {activeTeam.members.map((m) => (
                    <div key={m.id} className="card" style={{ padding: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
                      <Avatar name={m.name} color={m.avatar_color} size={36} status={m.status} showPresence />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: 13.5 }}>{m.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{m.title}</div>
                      </div>
                      <span className="badge" style={{ background: 'var(--bg-subtle)', color: 'var(--text-primary)' }}>
                        {m.role}
                      </span>
                      {m.id !== currentUser.id && activeTeam.my_role === 'owner' && (
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={async () => {
                            await api.removeTeamMember(activeTeam.id, m.id);
                            loadTeams();
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Create Team Modal */}
      {showNewTeam && (
        <div className="modal-backdrop" onClick={() => setShowNewTeam(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Create Team</h3>
              <button className="btn-icon" onClick={() => setShowNewTeam(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <input className="input" autoFocus placeholder="Team Name (e.g. Projects)" value={teamName} onChange={(e) => setTeamName(e.target.value)} />
              <textarea className="textarea" placeholder="Description (optional)" value={teamDesc} onChange={(e) => setTeamDesc(e.target.value)} />
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                Add Members ({teamMemberIds.length} selected)
              </div>
              <input
                className="input"
                placeholder="Search people by name, email, or department..."
                value={teamMemberSearch}
                onChange={(e) => setTeamMemberSearch(e.target.value)}
                style={{ padding: '7px 10px', fontSize: 13 }}
              />
              <div style={{ maxHeight: 190, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {allUsers
                  .filter(
                    (u) =>
                      u.id !== currentUser.id &&
                      (u.name.toLowerCase().includes(teamMemberSearch.toLowerCase()) ||
                        u.email.toLowerCase().includes(teamMemberSearch.toLowerCase()) ||
                        u.department.toLowerCase().includes(teamMemberSearch.toLowerCase()))
                  )
                  .map((u) => {
                    const isSel = teamMemberIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        className={`list-item ${isSel ? 'list-item--active' : ''}`}
                        onClick={() =>
                          setTeamMemberIds((prev) => (prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]))
                        }
                      >
                        <Avatar name={u.name} color={u.avatar_color} size={30} status={u.status} showPresence />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{u.name}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{u.title}</div>
                        </div>
                        {isSel && <Check size={16} color="var(--brand-primary)" />}
                      </button>
                    );
                  })}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowNewTeam(false)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={!teamName.trim()}
                onClick={async () => {
                  if (!teamName.trim()) return;
                  const res = await api.createTeam({ name: teamName, description: teamDesc, memberIds: teamMemberIds });
                  setTeamName('');
                  setTeamDesc('');
                  setTeamMemberIds([]);
                  setShowNewTeam(false);
                  setActiveTeamId(res.teamId);
                  loadTeams();
                }}
              >
                Create Team
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Channel Modal */}
      {showNewChannel && activeTeamId && (
        <div className="modal-backdrop" onClick={() => setShowNewChannel(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Create Channel</h3>
              <button className="btn-icon" onClick={() => setShowNewChannel(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <input className="input" placeholder="channel-name" value={chName} onChange={(e) => setChName(e.target.value)} />
              <select className="select" value={chType} onChange={(e) => setChType(e.target.value as 'public' | 'private')}>
                <option value="public">Public — Anyone on the team</option>
                <option value="private">Private — Invite only</option>
              </select>
            </div>
            <div className="modal-footer">
              <button
                className="btn btn-primary"
                onClick={async () => {
                  if (!chName.trim()) return;
                  await api.createChannel(activeTeamId, { name: chName, type: chType });
                  setChName('');
                  setShowNewChannel(false);
                  loadTeams();
                }}
              >
                Create Channel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
