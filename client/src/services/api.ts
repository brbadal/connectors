const TOKEN_KEY = 'connectors_token';
const DEFAULT_PROD_API =
  typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app')
    ? 'https://connectors-server.onrender.com'
    : '';
export const API_BASE = (import.meta.env.VITE_API_URL || DEFAULT_PROD_API).replace(/\/$/, '');

export function resolveApiUrl(url?: string): string {
  if (!url) return '';
  if (url.startsWith('/api/')) return `${API_BASE}${url}`;
  return url;
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}/api${path}`, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    if (!contentType.includes('application/json')) {
      throw new Error('Backend server is not connected. Set VITE_API_URL to your deployed Connectors server.');
    }
    const err = await res.json().catch(() => ({ error: 'Request failed' }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  if (!contentType.includes('application/json')) {
    throw new Error('Backend server is not connected. Set VITE_API_URL to your deployed Connectors server.');
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<{ token: string; user: any }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (data: { name: string; email: string; password: string; title?: string; department?: string }) =>
    request<{ token: string; user: any }>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  demoLogin: () => request<{ token: string; user: any }>('/auth/demo', { method: 'POST' }),
  googleLogin: (data: { email?: string; name?: string; idToken?: string }) =>
    request<{ token: string; user: any }>('/auth/google', { method: 'POST', body: JSON.stringify(data) }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request<{ user: any; sessionId: string }>('/auth/me'),
  getSessions: () => request<{ sessions: any[] }>('/auth/sessions'),
  revokeSession: (id: string) => request(`/auth/sessions/${id}`, { method: 'DELETE' }),
  updateProfile: (data: Record<string, unknown>) =>
    request<{ user: any }>('/auth/profile', { method: 'PATCH', body: JSON.stringify(data) }),
  updatePassword: (currentPassword: string, newPassword: string) =>
    request('/auth/password', { method: 'PATCH', body: JSON.stringify({ currentPassword, newPassword }) }),
  deleteAccount: () => request<{ ok: boolean }>('/auth/account', { method: 'DELETE' }),
  forgotPassword: (email: string) =>
    request<{ ok: boolean; demoCode?: string; message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  resetPassword: (email: string, code: string, newPassword: string) =>
    request<{ ok: boolean }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, code, newPassword }),
    }),

  // Users & Contacts
  getAllUsers: () => request<{ users: any[] }>('/users/all'),
  publishPublicKey: (publicKey: string) =>
    request('/users/public-key', { method: 'POST', body: JSON.stringify({ publicKey }) }),
  searchUsers: (q: string) => request<{ users: any[] }>(`/users/search?q=${encodeURIComponent(q)}`),
  updateStatus: (status?: string, custom_status?: string) =>
    request<{ status: string; custom_status: string }>('/users/status', { method: 'PATCH', body: JSON.stringify({ status, custom_status }) }),
  updatePreferences: (data: Record<string, unknown>) =>
    request<{ user: any }>('/users/preferences', { method: 'PATCH', body: JSON.stringify(data) }),
  getContacts: () => request<{ contacts: any[]; pendingIncoming: any[]; blocked: any[] }>('/users/contacts'),
  sendContactRequest: (contactId: string, groupName?: string) =>
    request('/users/contacts/request', { method: 'POST', body: JSON.stringify({ contactId, groupName }) }),
  respondContactRequest: (id: string, action: 'accept' | 'reject') =>
    request(`/users/contacts/${id}/respond`, { method: 'POST', body: JSON.stringify({ action }) }),
  updateContactGroup: (contactId: string, groupName: string) =>
    request(`/users/contacts/${contactId}/group`, { method: 'PATCH', body: JSON.stringify({ groupName }) }),
  blockUser: (blockedId: string) => request('/users/block', { method: 'POST', body: JSON.stringify({ blockedId }) }),
  unblockUser: (blockedId: string) => request(`/users/unblock/${blockedId}`, { method: 'DELETE' }),

  // Chat
  getConversations: (onlyHidden = false) =>
    request<{ conversations: any[] }>(onlyHidden ? '/chat/conversations?onlyHidden=1' : '/chat/conversations'),
  createConversation: (data: { type?: 'dm' | 'group'; name?: string; memberIds: string[] }) =>
    request<{ conversationId: string }>('/chat/conversations', { method: 'POST', body: JSON.stringify(data) }),
  updateConversation: (
    convId: string,
    data: {
      name?: string;
      addMemberIds?: string[];
      removeMemberId?: string;
      is_favorite?: boolean;
      muted?: boolean;
      is_hidden?: boolean;
      markUnread?: boolean;
      avatar_url?: string;
      avatar_color?: string;
    }
  ) => request(`/chat/conversations/${convId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  respondConversationRequest: (convId: string, action: 'accept' | 'decline' | 'block') =>
    request(`/chat/conversations/${convId}/respond`, { method: 'POST', body: JSON.stringify({ action }) }),
  getMessages: (convId: string) => request<{ messages: any[] }>(`/chat/conversations/${convId}/messages`),
  sendMessage: (convId: string, data: { content: string; type?: string; attachments?: any[]; replyToId?: string }) =>
    request<{ message: any }>(`/chat/conversations/${convId}/messages`, { method: 'POST', body: JSON.stringify(data) }),
  markConversationRead: (convId: string) => request(`/chat/conversations/${convId}/read`, { method: 'POST' }),
  editMessage: (id: string, content: string) =>
    request<{ message: any }>(`/chat/messages/${id}`, { method: 'PATCH', body: JSON.stringify({ content }) }),
  deleteMessage: (id: string) => request<{ message: any }>(`/chat/messages/${id}`, { method: 'DELETE' }),
  bulkDeleteMessages: (messageIds: string[]) =>
    request<{ deletedIds: string[] }>('/chat/messages/bulk-delete', {
      method: 'POST',
      body: JSON.stringify({ messageIds }),
    }),
  reactMessage: (id: string, emoji: string) =>
    request<{ message: any }>(`/chat/messages/${id}/react`, { method: 'POST', body: JSON.stringify({ emoji }) }),
  pinMessage: (id: string) => request<{ message: any }>(`/chat/messages/${id}/pin`, { method: 'POST' }),
  forwardMessage: (id: string, targetConversationId: string) =>
    request<{ message: any }>(`/chat/messages/${id}/forward`, { method: 'POST', body: JSON.stringify({ targetConversationId }) }),
  searchMessages: (q: string) => request<{ results: any[] }>(`/chat/search?q=${encodeURIComponent(q)}`),

  // Teams & Channels
  getTeams: () => request<{ teams: any[] }>('/teams'),
  createTeam: (data: { name: string; description?: string; isPublic?: boolean; memberIds?: string[] }) =>
    request<{ teamId: string }>('/teams', { method: 'POST', body: JSON.stringify(data) }),
  updateTeam: (teamId: string, data: { name?: string; description?: string }) =>
    request(`/teams/${teamId}`, { method: 'PATCH', body: JSON.stringify(data) }),
  addTeamMember: (teamId: string, userId: string, role?: string) =>
    request(`/teams/${teamId}/members`, { method: 'POST', body: JSON.stringify({ userId, role }) }),
  removeTeamMember: (teamId: string, userId: string) => request(`/teams/${teamId}/members/${userId}`, { method: 'DELETE' }),
  createChannel: (teamId: string, data: { name: string; description?: string; type?: 'public' | 'private' }) =>
    request<{ channel: any }>(`/teams/${teamId}/channels`, { method: 'POST', body: JSON.stringify(data) }),
  getChannelMessages: (channelId: string) => request<{ messages: any[] }>(`/teams/channels/${channelId}/messages`),
  sendChannelMessage: (channelId: string, data: { content: string; type?: string; attachments?: any[]; threadParentId?: string }) =>
    request<{ message: any }>(`/teams/channels/${channelId}/messages`, { method: 'POST', body: JSON.stringify(data) }),
  getThread: (channelId: string, parentId: string) =>
    request<{ parent: any; replies: any[] }>(`/teams/channels/${channelId}/threads/${parentId}`),

  // Meetings & Calls
  getMeetings: () => request<{ meetings: any[] }>('/meetings'),
  createMeeting: (data: Record<string, unknown>) =>
    request<{ id: string; meeting_code: string }>('/meetings', { method: 'POST', body: JSON.stringify(data) }),
  updateMeeting: (id: string, data: Record<string, unknown>) =>
    request(`/meetings/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  deleteMeeting: (id: string) => request(`/meetings/${id}`, { method: 'DELETE' }),
  getCalls: () => request<{ calls: any[] }>('/calls'),
  getActiveCalls: () => request<{ calls: any[] }>('/calls/active'),

  // Files
  getFiles: (q = '') => request<{ files: any[] }>(`/files?q=${encodeURIComponent(q)}`),
  uploadFile: (
    file: File | Blob,
    filename?: string,
    meta?: { conversationId?: string; channelId?: string; permissions?: string; onProgress?: (percent: number) => void }
  ) => {
    const fd = new FormData();
    fd.append('file', file, filename || (file instanceof File ? file.name : 'recording.webm'));
    if (meta?.conversationId) fd.append('conversationId', meta.conversationId);
    if (meta?.channelId) fd.append('channelId', meta.channelId);
    if (meta?.permissions) fd.append('permissions', meta.permissions);

    if (!meta?.onProgress) {
      return request<{ file: any }>('/files/upload', { method: 'POST', body: fd });
    }

    return new Promise<{ file: any }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/api/files/upload`);
      const token = getToken();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          meta.onProgress!(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
        }
      };

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            meta.onProgress!(100);
            resolve(data);
          } else {
            reject(new Error(data.error || `HTTP ${xhr.status}`));
          }
        } catch {
          reject(new Error(`HTTP ${xhr.status || 500}`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading file'));
      xhr.send(fd);
    });
  },
  updateFilePermissions: (id: string, permissions: string) =>
    request(`/files/${id}/permissions`, { method: 'PATCH', body: JSON.stringify({ permissions }) }),
  deleteFile: (id: string) => request(`/files/${id}`, { method: 'DELETE' }),

  // Notifications
  getNotifications: () => request<{ notifications: any[] }>('/notifications'),
  markNotificationRead: (id: string) => request(`/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => request('/notifications/read-all', { method: 'POST' }),

  // AI
  aiRewrite: (text: string, tone: string) =>
    request<{ rewritten: string }>('/ai/rewrite', { method: 'POST', body: JSON.stringify({ text, tone }) }),
  aiTranslate: (text: string, targetLanguage: string) =>
    request<{ translated: string }>('/ai/translate', { method: 'POST', body: JSON.stringify({ text, targetLanguage }) }),
  aiSuggest: (conversationId?: string, channelId?: string, lastMessage?: string, draft?: string) =>
    request<{ suggestions: string[] }>('/ai/suggest', {
      method: 'POST',
      body: JSON.stringify({ conversationId, channelId, lastMessage, draft }),
    }),
  aiSummarize: (
    conversationId?: string,
    channelId?: string,
    messages?: Array<{ id?: string; sender: string; content: string; createdAt?: string }>,
    extra?: {
      pinnedTexts?: string[];
      pinnedItems?: Array<{ id?: string; sender: string; text: string; createdAt?: string }>;
      docs?: Array<{ name: string; url: string; downloadUrl?: string; senderName?: string; createdAt?: string }>;
    }
  ) =>
    request<{
      summary: string;
      actionItems: string[];
      links?: Array<{ url: string; sender: string; context: string; messageId?: string; createdAt?: string }>;
      ticketsAndFeedback?: Array<{ sender: string; text: string; tag: string; urls?: string[]; messageId?: string; createdAt?: string }>;
      notes?: Array<{ sender: string; text: string; messageId?: string; createdAt?: string }>;
      docs?: Array<{ name: string; url: string; downloadUrl?: string; senderName?: string; createdAt?: string }>;
      participants: string[];
      messageCount: number;
    }>('/ai/summarize', {
      method: 'POST',
      body: JSON.stringify({
        conversationId,
        channelId,
        messages,
        pinnedTexts: extra?.pinnedTexts,
        pinnedItems: extra?.pinnedItems,
        docs: extra?.docs,
      }),
    }),
  aiMeetingNotes: (title: string, chatMessages: Array<{ sender: string; text: string }>, participants: string[]) =>
    request<{ notes: string; actionItems: string[] }>('/ai/meeting-notes', {
      method: 'POST',
      body: JSON.stringify({ title, chatMessages, participants }),
    }),
  aiSearch: (q: string) => request<{ results: any[] }>(`/ai/search?q=${encodeURIComponent(q)}`),

  // AI Meeting Assistant
  sttChunk: (audio: Blob, language = 'en-US') => {
    const fd = new FormData();
    fd.append('audio', audio, 'chunk.webm');
    fd.append('language', language);
    return request<{ text: string; provider: string }>('/meeting-ai/stt', { method: 'POST', body: fd });
  },
  analyzeMeetingAi: (payload: {
    title: string;
    segments: Array<{ id?: string; speakerId?: string; speakerName: string; text: string; language?: string; timestampMs: number }>;
    participantNames: string[];
  }) =>
    request<{
      overview: string;
      discussionPoints: string[];
      decisions: Array<{ id: string; text: string; participants: string[]; timestampMs: number; segmentId?: string }>;
      actionItems: Array<{
        id: string;
        text: string;
        assigneeName: string;
        deadline: string;
        status: 'open' | 'done';
        timestampMs?: number;
        segmentId?: string;
      }>;
      pendingQuestions: Array<{ id: string; text: string; speakerName: string; timestampMs: number }>;
      nextSteps: string[];
    }>('/meeting-ai/analyze', { method: 'POST', body: JSON.stringify(payload) }),
  askMeetingAi: (payload: {
    question: string;
    title: string;
    segments: Array<{ id?: string; speakerName: string; text: string; timestampMs: number }>;
    participantNames: string[];
  }) =>
    request<{
      answer: string;
      citations: Array<{ id: string; speakerName: string; text: string; timestampMs: number }>;
    }>('/meeting-ai/ask', { method: 'POST', body: JSON.stringify(payload) }),
  finalizeMeetingAi: (payload: {
    roomId: string;
    meetingCode?: string;
    title: string;
    callType: 'audio' | 'video';
    isGroup: boolean;
    participants: Array<{ id: string; name: string }>;
    startedAt: string;
    endedAt: string;
    durationSeconds: number;
    segments: Array<{ id?: string; speakerId?: string; speakerName: string; text: string; language?: string; timestampMs: number }>;
    consentList?: Array<{ userId: string; name: string; consentedAt: string }>;
    hasRecording?: boolean;
  }) =>
    request<{ id: string; overview: string; recordingStatus?: string; transcriptStatus?: string }>('/meeting-ai/finalize', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  uploadMeetingRecording: (
    id: string,
    blob: Blob,
    filename: string,
    onProgress?: (percent: number) => void
  ): Promise<{ ok: boolean; recordingUrl: string; recordingMime: string; recordingSize: number; recordingStatus: string }> => {
    const fd = new FormData();
    fd.append('recording', blob, filename);
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/api/meeting-ai/history/${id}/recording`);
      const token = getToken();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) resolve(data);
          else reject(new Error(data.error || `Recording upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Recording upload failed (${xhr.status})`));
        }
      };
      xhr.onerror = () => reject(new Error('Network error while uploading recording'));
      xhr.send(fd);
    });
  },
  getMeetingRecordingStreamUrl: (id: string, download = false): string => {
    const token = getToken() || '';
    const base = resolveApiUrl(`/api/meeting-ai/history/${id}/recording/stream`);
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}token=${encodeURIComponent(token)}${download ? '&download=1' : ''}`;
  },
  updateMeetingTranscript: (
    id: string,
    updates: Array<{ id: string; text?: string; speakerName?: string }>
  ) => request<{ ok: boolean }>(`/meeting-ai/history/${id}/transcript`, { method: 'PATCH', body: JSON.stringify({ updates }) }),
  retryMeetingTranscript: (id: string) =>
    request<{ ok: boolean; count?: number; error?: string }>(`/meeting-ai/history/${id}/retry-transcript`, { method: 'POST' }),
  getMeetingHistory: (q = '', type = 'all') =>
    request<{ records: any[] }>(`/meeting-ai/history?q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}`),
  getMeetingHistoryDetail: (id: string) =>
    request<{ record: any; transcript: any[]; tasks: any[] }>(`/meeting-ai/history/${id}`),
  updateMeetingHistory: (id: string, body: Record<string, unknown>) =>
    request(`/meeting-ai/history/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  createMeetingTask: (id: string, body: { title: string; assigneeId?: string; assigneeName?: string; dueText?: string }) =>
    request<{ task: any }>(`/meeting-ai/history/${id}/tasks`, { method: 'POST', body: JSON.stringify(body) }),
  updateMeetingTask: (taskId: string, body: { status?: 'open' | 'done'; title?: string; assigneeName?: string; dueText?: string }) =>
    request(`/meeting-ai/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(body) }),
  shareMeetingSummary: (id: string) => request<{ ok: boolean; sharedWith: number }>(`/meeting-ai/history/${id}/share`, { method: 'POST' }),
  deleteMeetingHistory: (id: string) => request(`/meeting-ai/history/${id}`, { method: 'DELETE' }),
};
