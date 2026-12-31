import React, { useEffect, useRef, useState } from 'react';
import { Bell, Send, SmilePlus, X } from 'lucide-react';
import { api, getToken, setToken } from './services/api';
import { connectSocket, disconnectSocket } from './services/socket';
import { decryptMessage, encryptMessage, ensureIdentityKeyPair, isEncryptedPayload } from './services/e2ee';
import { AuthScreen } from './components/AuthScreen';
import { LandingPage } from './components/LandingPage';
import { Avatar } from './components/Avatar';
import { ConnectorsLogo } from './components/ConnectorsLogo';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { TeamsView } from './components/TeamsView';
import { MeetingsCalendarView } from './components/MeetingsCalendarView';
import { CallsView } from './components/CallsView';
import { ContactsView } from './components/ContactsView';
import { FilesView } from './components/FilesView';
import { ActivityView } from './components/ActivityView';
import { SettingsView } from './components/SettingsView';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { NewConversationModal } from './components/NewConversationModal';
import { WebRTCCallModal, type ActiveCallSession } from './components/WebRTCCallModal';
import { MeetingRecordingPlayerModal, type PostMeetingProcessingState } from './components/MeetingRecordingPlayerModal';
import type { AppNotification, Conversation, NavSection, PresenceStatus, User } from './types';

const VALID_SECTIONS: NavSection[] = ['activity', 'chat', 'teams', 'meetings', 'calls', 'contacts', 'calendar', 'files', 'settings'];

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [authView, setAuthView] = useState<'landing' | 'login' | 'register'>('landing');
  const [section, setSection] = useState<NavSection>(() => {
    const h = window.location.hash.replace(/^#/, '') as NavSection;
    return VALID_SECTIONS.includes(h) ? h : 'chat';
  });
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [toasts, setToasts] = useState<
    Array<{
      id: string;
      title: string;
      body: string;
      conversationId?: string;
      senderId?: string;
      messageId?: string;
      type?: string;
      link?: string;
    }>
  >([]);
  const [toastReplies, setToastReplies] = useState<Record<string, string>>({});
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const [callSession, setCallSession] = useState<ActiveCallSession | null>(null);
  const [postMeetingRecordId, setPostMeetingRecordId] = useState<string | null>(null);
  const [postMeetingProcessing, setPostMeetingProcessing] = useState<PostMeetingProcessingState | null>(null);
  const [activeJoinableCalls, setActiveJoinableCalls] = useState<
    Array<{ callId: string; type: 'audio' | 'video'; participants: string[]; joinedCount: number; groupConvId?: string }>
  >([]);
  const [e2eePrivateKey, setE2eePrivateKey] = useState<CryptoKey | null>(null);
  const e2eeKeyRef = useRef<CryptoKey | null>(null);
  const usersRef = useRef<User[]>([]);
  const convsRef = useRef<Conversation[]>([]);

  useEffect(() => {
    if (window.location.hash.replace(/^#/, '') !== section) {
      window.location.hash = section;
    }
  }, [section]);

  useEffect(() => {
    const onHashChange = () => {
      const h = window.location.hash.replace(/^#/, '') as NavSection;
      if (VALID_SECTIONS.includes(h)) setSection(h);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onProcessing = (e: Event) => {
      const detail = (e as CustomEvent<PostMeetingProcessingState>).detail;
      if (!detail) return;
      setPostMeetingRecordId(null);
      setPostMeetingProcessing(detail);
    };
    const onProgress = (e: Event) => {
      const pct = (e as CustomEvent<{ pct: number }>).detail?.pct;
      if (typeof pct === 'number') {
        setPostMeetingProcessing((prev) => (prev ? { ...prev, uploadProgress: pct } : prev));
      }
    };
    const onReady = (e: Event) => {
      const recId = (e as CustomEvent<{ recordId: string }>).detail?.recordId;
      if (recId) {
        setPostMeetingProcessing(null);
        setPostMeetingRecordId(recId);
      }
    };
    const onOpenRecord = (e: Event) => {
      const recId = (e as CustomEvent<{ recordId: string }>).detail?.recordId;
      if (recId) {
        setPostMeetingProcessing(null);
        setPostMeetingRecordId(recId);
      }
    };
    window.addEventListener('connectors:meeting-processing', onProcessing);
    window.addEventListener('connectors:meeting-upload-progress', onProgress);
    window.addEventListener('connectors:meeting-ready', onReady);
    window.addEventListener('connectors:open-meeting-record', onOpenRecord);

    const params = new URLSearchParams(window.location.search);
    const sharedRecId = params.get('meetingRecord');
    if (sharedRecId) {
      setPostMeetingRecordId(sharedRecId);
      params.delete('meetingRecord');
      const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState({}, '', nextUrl);
    }

    return () => {
      window.removeEventListener('connectors:meeting-processing', onProcessing);
      window.removeEventListener('connectors:meeting-upload-progress', onProgress);
      window.removeEventListener('connectors:meeting-ready', onReady);
      window.removeEventListener('connectors:open-meeting-record', onOpenRecord);
    };
  }, []);

  useEffect(() => {
    e2eeKeyRef.current = e2eePrivateKey;
  }, [e2eePrivateKey]);

  useEffect(() => {
    usersRef.current = allUsers;
  }, [allUsers]);

  useEffect(() => {
    convsRef.current = conversations;
  }, [conversations]);

  const toastTimersRef = useRef<Record<string, number>>({});

  const scheduleToastDismiss = (id: string, delay = 8000) => {
    if (toastTimersRef.current[id]) window.clearTimeout(toastTimersRef.current[id]);
    toastTimersRef.current[id] = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
      delete toastTimersRef.current[id];
    }, delay);
  };

  const pauseToastDismiss = (id: string) => {
    if (toastTimersRef.current[id]) {
      window.clearTimeout(toastTimersRef.current[id]);
      delete toastTimersRef.current[id];
    }
  };

  const pushToast = (
    title: string,
    body: string,
    meta?: { conversationId?: string; senderId?: string; messageId?: string; type?: string; link?: string }
  ) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, title, body, ...meta }]);
    scheduleToastDismiss(id, 8000);
  };

  const loadWorkspaceData = async () => {
    const [uRes, cRes, nRes, acRes] = await Promise.all([
      api.getAllUsers(),
      api.getConversations(),
      api.getNotifications(),
      api.getActiveCalls().catch(() => ({ calls: [] })),
    ]);
    setAllUsers(uRes.users);
    setConversations(cRes.conversations);
    setNotifications(nRes.notifications);
    setActiveJoinableCalls(acRes.calls || []);
    const urlConv = new URLSearchParams(window.location.search).get('conv');
    if (urlConv && cRes.conversations.some((c: Conversation) => c.id === urlConv)) {
      setActiveConvId(urlConv);
    }
  };

  // Restore session
  useEffect(() => {
    const tok = getToken();
    if (!tok) {
      setBooting(false);
      return;
    }
    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, []);

  // Theme sync
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', user?.theme || 'light');
  }, [user?.theme]);

  // Ctrl+K Global Search shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowGlobalSearch((s) => !s);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Socket & Data Bootstrap when authenticated
  useEffect(() => {
    if (!user) return;
    ensureIdentityKeyPair(user.id)
      .then(async ({ publicKeyJwk, privateKey }) => {
        setE2eePrivateKey(privateKey);
        await api.publishPublicKey(publicKeyJwk);
        loadWorkspaceData();
      })
      .catch(() => loadWorkspaceData());

    const sock = connectSocket();

    sock.on('user:presence', ({ userId, status, custom_status }: { userId: string; status: PresenceStatus; custom_status?: string }) => {
      setAllUsers((prev) =>
        prev.map((u) =>
          u.id === userId ? { ...u, status, custom_status: custom_status ?? u.custom_status } : u
        )
      );
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          members: c.members.map((m) =>
            m.id === userId ? { ...m, status, custom_status: custom_status ?? m.custom_status } : m
          ),
        }))
      );
    });

    sock.on('message:new', async (msg: any) => {
      api.getConversations().then((r) => setConversations(r.conversations));
      if (msg.sender_id !== user.id && !user.notification_prefs?.dnd) {
        let preview = msg.content || '';
        if (isEncryptedPayload(preview)) {
          const uMap = new Map(usersRef.current.map((u) => [u.id, u]));
          preview = await decryptMessage(preview, user.id, e2eeKeyRef.current, uMap);
        }
        const conv = convsRef.current.find((c) => c.id === msg.conversation_id);
        if (conv?.muted) return;
        const senderName = msg.sender?.name || 'Colleague';
        const isGroup = conv?.type === 'group';
        const toastTitle = isGroup ? conv?.name || 'Group Chat' : senderName;
        const toastBody = isGroup ? `${senderName}: ${preview}` : preview;

        pushToast(toastTitle, toastBody, {
          conversationId: msg.conversation_id,
          senderId: msg.sender_id,
          messageId: msg.id,
        });
      }
    });

    sock.on('conversation:created', () => {
      api.getAllUsers().then((r) => setAllUsers(r.users));
      api.getConversations().then((r) => setConversations(r.conversations));
    });

    sock.on('notification:new', (n: any) => {
      api.getNotifications().then((r) => setNotifications(r.notifications));
      const mutedConv = n.metadata?.conversationId
        ? convsRef.current.find((c) => c.id === n.metadata.conversationId)?.muted
        : false;
      if (!user.notification_prefs?.dnd && !mutedConv) {
        pushToast(n.title, n.body, {
          type: n.type,
          link: n.link,
          conversationId: n.metadata?.conversationId,
        });
      }
    });

    sock.on('call:incoming', ({ callId, caller, type, isGroup }: { callId: string; caller: User; type: 'audio' | 'video'; isGroup: boolean }) => {
      setCallSession({
        callId,
        mode: 'incoming',
        type,
        isGroup,
        title: caller?.name || 'Incoming Call',
        caller,
        targetUserIds: caller ? [caller.id] : [],
      });
    });

    sock.on('call:rejected', ({ callId, rejectorName }: { callId?: string; rejectorName?: string }) => {
      setCallSession((prev) => (prev && (!callId || prev.callId === callId) ? null : prev));
      pushToast('Call declined', `${rejectorName || 'Participant'} declined your call`);
    });

    sock.on('call:ended', ({ callId, endedBy, endedByName }: { callId?: string; endedBy?: string; endedByName?: string }) => {
      setCallSession((prev) => (prev && (!callId || prev.callId === callId) ? null : prev));
      if (callId) {
        setActiveJoinableCalls((prev) => prev.filter((c) => c.callId !== callId));
      }
      if (endedBy && endedBy !== user.id) {
        pushToast('Call ended', `${endedByName || 'Participant'} ended the call`);
      }
    });

    sock.on(
      'call:active-update',
      (data: {
        callId: string;
        type: 'audio' | 'video';
        participants: string[];
        joinedCount: number;
        groupConvId?: string;
        active: boolean;
      }) => {
        setActiveJoinableCalls((prev) => {
          const filtered = prev.filter((c) => c.callId !== data.callId);
          if (!data.active || data.joinedCount === 0) return filtered;
          return [...filtered, data];
        });
      }
    );

    return () => {
      disconnectSocket();
    };
  }, [user?.id]);

  const handleStartCall = (targetUserIds: string[], type: 'audio' | 'video', isGroup: boolean, groupConvId?: string) => {
    const sock = connectSocket();
    const roomId = `call-${Date.now().toString(36)}`;
    const names = targetUserIds
      .map((id) => allUsers.find((u) => u.id === id)?.name)
      .filter(Boolean)
      .join(', ');

    sock.emit('call:initiate', { targetUserIds, type, isGroup, roomId, groupConvId });
    setCallSession({
      callId: roomId,
      mode: 'outgoing',
      type,
      isGroup,
      title: names || 'Call',
      targetUserIds,
    });
  };

  const handleRejoinCall = (call: { callId: string; type: 'audio' | 'video'; participants: string[]; groupConvId?: string }) => {
    const sock = connectSocket();
    sock.emit('call:rejoin', { callId: call.callId });
    const names = call.participants
      .filter((id) => id !== user?.id)
      .map((id) => allUsers.find((u) => u.id === id)?.name)
      .filter(Boolean)
      .join(', ');
    setCallSession({
      callId: call.callId,
      mode: 'active',
      type: call.type,
      isGroup: call.participants.length > 2,
      title: names || 'Ongoing Call',
      targetUserIds: call.participants.filter((id) => id !== user?.id),
    });
  };

  const handleJoinMeeting = ({ title, meetingCode }: { title: string; meetingCode: string }) => {
    setCallSession({
      callId: meetingCode,
      mode: 'meeting',
      type: 'video',
      isGroup: true,
      title,
      targetUserIds: [],
      meetingCode,
    });
  };

  const handleStartChatWithUser = async (userId: string) => {
    const res = await api.createConversation({ type: 'dm', memberIds: [userId] });
    await loadWorkspaceData();
    setActiveConvId(res.conversationId);
    setSection('chat');
  };

  if (booting) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
        Loading Connectors...
      </div>
    );
  }

  if (!user) {
    if (authView === 'landing') {
      return (
        <LandingPage
          onSignIn={() => setAuthView('login')}
          onSignUp={() => setAuthView('register')}
          onDemo={async () => {
            const res = await api.demoLogin();
            setToken(res.token);
            setUser(res.user);
          }}
        />
      );
    }
    return (
      <AuthScreen
        initialMode={authView}
        onBack={() => setAuthView('landing')}
        onAuthenticated={(u) => setUser(u)}
      />
    );
  }

  const unreadNotifications = notifications.filter((n) => !n.is_read).length;
  const unreadChats = conversations.filter((c) => !c.muted).reduce((acc, c) => acc + (c.unread_count || 0), 0);

  return (
    <div className="app-shell">
      <Sidebar
        user={user}
        activeSection={section}
        onSelectSection={setSection}
        unreadNotifications={unreadNotifications}
        unreadChats={unreadChats}
        onOpenGlobalSearch={() => setShowGlobalSearch(true)}
        onOpenNewChat={() => setShowNewChat(true)}
        onUpdateStatus={async (status, custom) => {
          const res = await api.updateStatus(status, custom);
          setUser((u) => (u ? { ...u, status: res.status as PresenceStatus, custom_status: res.custom_status } : u));
        }}
        onUserUpdated={setUser}
        onToggleTheme={async () => {
          const next = user.theme === 'dark' ? 'light' : 'dark';
          const res = await api.updatePreferences({ theme: next });
          setUser(res.user);
        }}
        onLogout={async () => {
          await api.logout().catch(() => {});
          setToken(null);
          disconnectSocket();
          setUser(null);
        }}
      />

      {section === 'activity' && (
        <ActivityView
          notifications={notifications}
          onRefresh={() => api.getNotifications().then((r) => setNotifications(r.notifications))}
          onNavigate={setSection}
          onSelectConv={setActiveConvId}
        />
      )}

      {section === 'chat' && (
        <ChatView
          currentUser={user}
          allUsers={allUsers}
          e2eePrivateKey={e2eePrivateKey}
          conversations={conversations}
          activeConvId={activeConvId}
          onSelectConv={setActiveConvId}
          onRefreshConversations={() => api.getConversations().then((r) => setConversations(r.conversations))}
          onStartCall={handleStartCall}
          activeJoinableCalls={activeJoinableCalls}
          onRejoinCall={handleRejoinCall}
          onOpenNewChat={() => setShowNewChat(true)}
        />
      )}

      {section === 'teams' && <TeamsView currentUser={user} allUsers={allUsers} />}

      {(section === 'meetings' || section === 'calendar') && (
        <MeetingsCalendarView
          mode={section}
          currentUser={user}
          allUsers={allUsers}
          onJoinMeeting={handleJoinMeeting}
        />
      )}

      {section === 'calls' && (
        <CallsView currentUser={user} allUsers={allUsers} onStartCall={handleStartCall} />
      )}

      {section === 'contacts' && (
        <ContactsView
          currentUser={user}
          onStartChat={handleStartChatWithUser}
          onStartCall={(ids, type) => handleStartCall(ids, type, false)}
        />
      )}

      {section === 'files' && <FilesView currentUser={user} />}

      {section === 'settings' && (
        <SettingsView
          user={user}
          onUserUpdated={setUser}
          onAccountDeleted={() => {
            setToken(null);
            disconnectSocket();
            setUser(null);
          }}
        />
      )}

      {showGlobalSearch && (
        <GlobalSearchModal
          currentUserId={user.id}
          e2eePrivateKey={e2eePrivateKey}
          allUsers={allUsers}
          onClose={() => setShowGlobalSearch(false)}
          onJumpToConversation={(convId) => {
            setActiveConvId(convId);
            setSection('chat');
          }}
          onJumpToSection={(sec) => setSection(sec)}
          onOpenUserChat={handleStartChatWithUser}
        />
      )}

      {showNewChat && (
        <NewConversationModal
          users={allUsers}
          currentUserId={user.id}
          onClose={() => setShowNewChat(false)}
          onCreated={async (convId) => {
            await loadWorkspaceData();
            setActiveConvId(convId);
            setSection('chat');
          }}
        />
      )}

      {callSession && (
        <WebRTCCallModal
          session={callSession}
          currentUser={user}
          allUsers={allUsers}
          onClose={() => setCallSession(null)}
          onUpdateSession={setCallSession}
        />
      )}

      {(postMeetingRecordId || postMeetingProcessing) && (
        <MeetingRecordingPlayerModal
          recordId={postMeetingRecordId}
          processingState={postMeetingProcessing}
          onClose={() => {
            setPostMeetingRecordId(null);
            setPostMeetingProcessing(null);
          }}
        />
      )}

      {/* Teams-Style Rich Indigo Notification Popups */}
      {toasts.length > 0 && (() => {
        const pos = user.notification_prefs?.popupPosition || 'bottom-right';
        const posStyle: React.CSSProperties = {
          top: pos.startsWith('top') ? 18 : 'auto',
          bottom: pos.startsWith('bottom') ? 20 : 'auto',
          left: pos.endsWith('left') ? 82 : 'auto',
          right: pos.endsWith('right') ? 20 : 'auto',
        };
        return (
        <div className="toast-stack" style={posStyle}>
          {toasts.map((t) => {
            const sender = t.senderId ? allUsers.find((u) => u.id === t.senderId) : undefined;
            return (
              <div
                key={t.id}
                className="toast"
                onMouseEnter={() => pauseToastDismiss(t.id)}
                onMouseLeave={() => {
                  if (!(toastReplies[t.id] || '').trim()) scheduleToastDismiss(t.id, 4000);
                }}
              >
                {/* Top App Header Row */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ConnectorsLogo size={18} showWordmark={false} />
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: '#E0E7FF' }}>Connectors</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {t.messageId && (
                      <button
                        type="button"
                        className="toast-icon-btn"
                        onClick={async () => {
                          await api.reactMessage(t.messageId!, '👍');
                          setToasts((p) => p.filter((x) => x.id !== t.id));
                        }}
                        title="React 👍"
                      >
                        <SmilePlus size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="toast-icon-btn"
                      onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))}
                      title="Dismiss"
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>

                {/* Sender Avatar + Message Preview */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    width: '100%',
                    cursor: 'pointer',
                  }}
                  onClick={() => {
                    if (t.conversationId) {
                      setActiveConvId(t.conversationId);
                      setSection('chat');
                    } else if (t.link?.startsWith('/contacts') || t.type === 'contact_request') {
                      setSection('contacts');
                    } else if (t.link?.startsWith('/meetings') || t.type === 'meeting') {
                      setSection('meetings');
                    } else if (t.link?.startsWith('/calls') || t.type === 'missed_call') {
                      setSection('calls');
                    } else if (t.link?.startsWith('/teams') || t.type === 'team_invite') {
                      setSection('teams');
                    } else if (t.link?.startsWith('/files') || t.type === 'file') {
                      setSection('files');
                    } else {
                      setSection('activity');
                    }
                    setToasts((p) => p.filter((x) => x.id !== t.id));
                  }}
                >
                  {sender ? (
                    <Avatar name={sender.name} color={sender.avatar_color} size={46} status={sender.status} showPresence />
                  ) : (
                    <div
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: '50%',
                        background: 'rgba(255,255,255,0.16)',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Bell size={20} />
                    </div>
                  )}

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14.5, color: '#FFFFFF', marginBottom: 2 }}>{t.title}</div>
                    <div
                      style={{
                        fontSize: 13,
                        color: '#E2E8F0',
                        lineHeight: 1.4,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {t.body}
                    </div>
                  </div>
                </div>

                {/* Integrated Quick Reply Bar */}
                {t.conversationId && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const reply = (toastReplies[t.id] || '').trim();
                      if (!reply || !t.conversationId || !user) return;
                      const targetConv = convsRef.current.find((c) => c.id === t.conversationId);
                      const payload =
                        e2eeKeyRef.current && targetConv
                          ? await encryptMessage(reply, user.id, e2eeKeyRef.current, targetConv.members)
                          : reply;
                      await api.sendMessage(t.conversationId, { content: payload, type: 'text' });
                      setToastReplies((prev) => ({ ...prev, [t.id]: '' }));
                      setToasts((p) => p.filter((x) => x.id !== t.id));
                      api.getConversations().then((r) => setConversations(r.conversations));
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      width: '100%',
                      background: 'rgba(15, 23, 42, 0.35)',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      borderRadius: 8,
                      padding: '4px 6px 4px 12px',
                    }}
                  >
                    <input
                      placeholder="Send a quick reply"
                      value={toastReplies[t.id] || ''}
                      onFocus={() => pauseToastDismiss(t.id)}
                      onChange={(e) => {
                        pauseToastDismiss(t.id);
                        setToastReplies((prev) => ({ ...prev, [t.id]: e.target.value }));
                      }}
                      style={{
                        flex: 1,
                        border: 'none',
                        outline: 'none',
                        background: 'transparent',
                        color: '#FFFFFF',
                        fontSize: 13,
                      }}
                    />
                    <button
                      type="submit"
                      className="toast-icon-btn"
                      disabled={!(toastReplies[t.id] || '').trim()}
                      title="Send"
                    >
                      <Send size={15} />
                    </button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
        );
      })()}
    </div>
  );
};

export default App;
