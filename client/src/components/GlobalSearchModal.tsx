import React, { useEffect, useState } from 'react';
import {
  Search,
  X,
  MessageSquare,
  FileText,
  Sparkles,
  ArrowUpRight,
  Users,
  Clock,
} from 'lucide-react';
import { api } from '../services/api';
import { decryptMessage, isEncryptedPayload } from '../services/e2ee';
import { Avatar } from './Avatar';
import type { User } from '../types';

interface Props {
  currentUserId?: string;
  e2eePrivateKey?: CryptoKey | null;
  allUsers?: User[];
  onClose: () => void;
  onJumpToConversation: (convId: string) => void;
  onJumpToSection: (sec: 'files' | 'contacts') => void;
  onOpenUserChat?: (userId: string) => void | Promise<void>;
}

type FilterTab = 'all' | 'people' | 'messages' | 'files';

export const GlobalSearchModal: React.FC<Props> = ({
  currentUserId,
  e2eePrivateKey = null,
  allUsers = [],
  onClose,
  onJumpToConversation,
  onJumpToSection,
  onOpenUserChat,
}) => {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<FilterTab>('all');
  const [aiMode, setAiMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [files, setFiles] = useState<any[]>([]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!query.trim()) {
        setMessages([]);
        setUsers([]);
        setFiles([]);
        return;
      }
      setLoading(true);
      try {
        const [msgRes, usrRes, fileRes] = await Promise.all([
          aiMode ? api.aiSearch(query) : api.searchMessages(query),
          api.searchUsers(query),
          api.getFiles(query),
        ]);
        const rawMsgs = msgRes.results || [];
        const userMap = new Map(allUsers.map((u) => [u.id, u]));
        const qLower = query.trim().toLowerCase();
        const decryptedMsgs = await Promise.all(
          rawMsgs.map(async (m: any) => {
            let content = String(m.content || '');
            if (isEncryptedPayload(content) && currentUserId && e2eePrivateKey) {
              content = await decryptMessage(content, currentUserId, e2eePrivateKey, userMap);
            }
            return { ...m, content };
          })
        );
        const visibleMsgs = decryptedMsgs.filter(
          (m) =>
            m.content &&
            !isEncryptedPayload(m.content) &&
            !m.content.startsWith('[Encrypted') &&
            m.content.toLowerCase().includes(qLower)
        );
        setMessages(visibleMsgs);
        setUsers(usrRes.users || []);
        setFiles(fileRes.files || []);
      } catch {
        // ignore transient errors
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, aiMode]);

  const highlightText = (text: string, q: string) => {
    if (!q.trim()) return text;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map((part, idx) =>
      part.toLowerCase() === q.toLowerCase() ? (
        <mark
          key={idx}
          style={{
            background: 'var(--brand-soft)',
            color: 'var(--brand-primary)',
            fontWeight: 700,
            borderRadius: 3,
            padding: '0 2px',
          }}
        >
          {part}
        </mark>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      )
    );
  };

  const totalCount = users.length + messages.length + files.length;
  const showPeople = (tab === 'all' || tab === 'people') && users.length > 0;
  const showMessages = (tab === 'all' || tab === 'messages') && messages.length > 0;
  const showFiles = (tab === 'all' || tab === 'files') && files.length > 0;

  return (
    <div className="modal-backdrop" onClick={onClose} style={{ alignItems: 'flex-start', paddingTop: '8vh' }}>
      <div
        className="modal-card"
        style={{
          maxWidth: 740,
          borderRadius: 18,
          boxShadow: 'none',
          border: '1px solid var(--border-strong)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Command Search Bar */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: 'var(--bg-surface)',
          }}
        >
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: 'var(--brand-soft)',
              color: 'var(--brand-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Search size={18} />
          </div>
          <input
            autoFocus
            placeholder="Search messages, colleagues, teams, or shared files..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontSize: 16,
              fontWeight: 500,
            }}
          />
          {query && (
            <button className="btn-icon" onClick={() => setQuery('')} title="Clear">
              <X size={16} />
            </button>
          )}
          <button
            className={`btn btn-sm ${aiMode ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setAiMode((m) => !m)}
            title="Toggle AI semantic search ranking"
          >
            <Sparkles size={14} /> AI Search
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div
          style={{
            padding: '10px 20px',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            {(
              [
                ['all', `All (${totalCount})`],
                ['people', `People (${users.length})`],
                ['messages', `Messages (${messages.length})`],
                ['files', `Files (${files.length})`],
              ] as Array<[FilterTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                className={`btn btn-sm ${tab === key ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="hide-on-mobile" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            {loading ? 'Searching...' : 'Press ESC to close'}
          </span>
        </div>

        {/* Results Body */}
        <div className="modal-body" style={{ minHeight: 320, maxHeight: 480, padding: '16px 20px', gap: 18 }}>
          {!query.trim() ? (
            <div style={{ padding: '24px 8px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: 14 }}>
                Search across everything in your <strong>Connectors</strong> workspace.
              </div>
              <div className="global-search-quick-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                <button
                  className="card"
                  onClick={() => setQuery('meeting')}
                  style={{ padding: 14, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 6 }}
                >
                  <Clock size={16} color="var(--brand-primary)" />
                  <div style={{ fontWeight: 600, fontSize: 13 }}>Find Meetings</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Try searching "meeting"</div>
                </button>
                <button
                  className="card"
                  onClick={() => {
                    onJumpToSection('contacts');
                    onClose();
                  }}
                  style={{ padding: 14, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 6 }}
                >
                  <Users size={16} color="var(--brand-secondary)" />
                  <div style={{ fontWeight: 600, fontSize: 13 }}>Browse Directory</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>View all teammates</div>
                </button>
                <button
                  className="card"
                  onClick={() => {
                    onJumpToSection('files');
                    onClose();
                  }}
                  style={{ padding: 14, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 6 }}
                >
                  <FileText size={16} color="var(--success)" />
                  <div style={{ fontWeight: 600, fontSize: 13 }}>Shared Files</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Open file browser</div>
                </button>
              </div>
            </div>
          ) : (
            <>
              {showPeople && (
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, letterSpacing: '0.05em' }}>
                    PEOPLE
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                    {users.map((u) => (
                      <button
                        key={u.id}
                        className="card"
                        style={{ padding: 10, display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', cursor: 'pointer' }}
                        onClick={async () => {
                          if (onOpenUserChat) {
                            await onOpenUserChat(u.id);
                          } else {
                            onJumpToSection('contacts');
                          }
                          onClose();
                        }}
                      >
                        <Avatar name={u.name} color={u.avatar_color} avatarUrl={u.avatar_url} size={36} status={u.status} showPresence />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13.5, fontWeight: 600 }}>{highlightText(u.name, query)}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                            {u.title} • {u.department}
                          </div>
                        </div>
                        <ArrowUpRight size={15} color="var(--text-muted)" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {showMessages && (
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, letterSpacing: '0.05em' }}>
                    MESSAGES
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {messages.map((m) => (
                      <button
                        key={m.id}
                        className="card"
                        style={{
                          padding: '10px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          textAlign: 'left',
                          width: '100%',
                          maxWidth: '100%',
                          overflow: 'hidden',
                        }}
                        onClick={() => {
                          if (m.conversation_id) onJumpToConversation(m.conversation_id);
                          onClose();
                        }}
                      >
                        <MessageSquare size={17} color="var(--brand-primary)" style={{ flexShrink: 0 }} />
                        <div style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 2 }}>
                            <span style={{ fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {m.sender?.name || m.sender_name || 'Message'}
                            </span>
                            <span style={{ fontSize: 11.5, color: 'var(--text-muted)', flexShrink: 0 }}>
                              {new Date(m.created_at).toLocaleDateString()}
                            </span>
                          </div>
                          <div
                            style={{
                              fontSize: 13,
                              color: 'var(--text-secondary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {highlightText(m.content, query)}
                          </div>
                        </div>
                        <ArrowUpRight size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {showFiles && (
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8, letterSpacing: '0.05em' }}>
                    FILES
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {files.map((f) => (
                      <button
                        key={f.id}
                        className="card"
                        style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}
                        onClick={() => {
                          onJumpToSection('files');
                          onClose();
                        }}
                      >
                        <FileText size={17} color="var(--brand-secondary)" />
                        <div style={{ flex: 1, fontSize: 13.5, fontWeight: 600 }}>
                          {highlightText(f.original_name, query)}
                        </div>
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{f.uploader_name}</span>
                        <ArrowUpRight size={15} color="var(--text-muted)" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!showPeople && !showMessages && !showFiles && !loading && (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '44px 16px', fontSize: 14 }}>
                  No results found for <strong>"{query}"</strong>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
