export type PresenceStatus = 'online' | 'away' | 'busy' | 'offline';

export type NavSection =
  | 'activity'
  | 'chat'
  | 'teams'
  | 'meetings'
  | 'calls'
  | 'contacts'
  | 'calendar'
  | 'files'
  | 'settings';

export interface NotificationPrefs {
  messages: boolean;
  calls: boolean;
  meetings: boolean;
  mentions: boolean;
  files: boolean;
  sound: boolean;
  dnd: boolean;
  popupPosition?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
}

export interface PrivacyPrefs {
  showReadReceipts: boolean;
  showTyping: boolean;
  showLastSeen: boolean;
  allowCallsFrom: 'everyone' | 'contacts';
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatar_color: string;
  avatar_url?: string;
  title: string;
  department: string;
  status: PresenceStatus;
  custom_status: string;
  theme: 'light' | 'dark';
  public_key?: string;
  notification_prefs?: NotificationPrefs;
  privacy_prefs?: PrivacyPrefs;
}

export interface Attachment {
  id?: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  downloadUrl?: string;
}

export interface Message {
  id: string;
  conversation_id?: string | null;
  channel_id?: string | null;
  thread_parent_id?: string | null;
  sender_id: string;
  sender: {
    id: string;
    name: string;
    avatar_color: string;
    avatar_url?: string;
    title?: string;
    status?: PresenceStatus;
  };
  content: string;
  type: 'text' | 'image' | 'video' | 'file' | 'voice' | 'gif' | 'announcement' | 'system';
  attachments: Attachment[];
  reply_to_id?: string | null;
  replyTo?: { id: string; content: string; type: string; senderName: string } | null;
  forwarded_from?: string | null;
  reactions: Record<string, string[]>;
  is_pinned: boolean;
  is_edited: boolean;
  is_deleted: boolean;
  read_by: string[];
  threadCount?: number;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: string;
  type: 'dm' | 'group';
  name: string;
  avatar_color: string;
  avatar_url?: string;
  unread_count: number;
  muted: boolean;
  is_favorite?: boolean;
  is_hidden?: boolean;
  request_status?: 'accepted' | 'pending';
  members: User[];
  lastMessage: Message | null;
  updated_at: string;
}

export interface Channel {
  id: string;
  team_id: string;
  name: string;
  description: string;
  type: 'public' | 'private';
  created_at: string;
}

export interface Team {
  id: string;
  name: string;
  description: string;
  avatar_color: string;
  is_public: boolean;
  my_role: 'owner' | 'admin' | 'member';
  channels: Channel[];
  members: Array<User & { role: string }>;
}

export interface Meeting {
  id: string;
  title: string;
  description: string;
  host_id: string;
  host: User | null;
  meeting_code: string;
  start_time: string;
  end_time: string;
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly';
  status: 'scheduled' | 'active' | 'ended';
  participants: Array<{ userId: string; rsvp: string; user: User | null }>;
  notes: string;
}

export interface CallRecord {
  id: string;
  caller_id: string;
  caller: User | null;
  participantUsers: User[];
  type: 'audio' | 'video';
  is_group: boolean;
  status: 'ended' | 'missed' | 'declined';
  started_at: string;
  duration_seconds: number;
}

export interface SharedFile {
  id: string;
  name: string;
  original_name: string;
  mime_type: string;
  size: number;
  uploaded_by: string;
  uploader_name: string;
  uploader_color: string;
  permissions: 'public' | 'team' | 'private';
  shared_with: string[];
  created_at: string;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  is_read: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
}
