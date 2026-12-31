import React, { useEffect, useRef, useState } from 'react';
import {
  Phone,
  Video,
  Pin,
  Sparkles,
  Search,
  Send,
  Paperclip,
  Mic,
  Square,
  Smile,
  Image as ImageIcon,
  Reply,
  Forward,
  Edit3,
  Trash2,
  CheckCheck,
  Download,
  X,
  Wand2,
  Languages,
  Copy,
  Check,
  MoreHorizontal,
  Plus,
  SmilePlus,
  Lock,
  ExternalLink,
  MailOpen,
  Heart,
  BellOff,
  EyeOff,
  Link as LinkIcon,
  LogOut,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  ZoomIn,
  ZoomOut,
  MessageSquare,
  Mail,
  Users,
  UserPlus,
  UserMinus,
  CheckSquare,
  Ban,
  BookPlus,
  FileText,
  Code2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  Quote,
  Type,
  Undo2,
  Redo2,
  Table2,
  Minus,
  IndentIncrease,
  IndentDecrease,
  RemoveFormatting,
  Pilcrow,
  Highlighter,
  Palette,
  ALargeSmall,
  Link2,
  ArrowDown,
  Camera,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { EmojiPickerPopover } from './EmojiPickerPopover';
import { api, getToken, resolveApiUrl } from '../services/api';
import { getSocket } from '../services/socket';
import { decryptMessage, encryptMessage, isEncryptedPayload } from '../services/e2ee';
import { addToCustomDictionary, findSpellingSuggestions } from '../services/autocorrect';
import { applyTextWrap, detectCodeLanguage, splitMessageSegments } from '../services/codeFormat';
import type { Attachment, Conversation, Message, User } from '../types';

interface Props {
  currentUser: User;
  allUsers: User[];
  e2eePrivateKey: CryptoKey | null;
  conversations: Conversation[];
  activeConvId: string | null;
  onSelectConv: (id: string) => void;
  onRefreshConversations: () => void;
  onStartCall: (targetUserIds: string[], type: 'audio' | 'video', isGroup: boolean, groupConvId?: string) => void;
  activeJoinableCalls?: Array<{ callId: string; type: 'audio' | 'video'; participants: string[]; joinedCount: number; groupConvId?: string }>;
  onRejoinCall?: (call: { callId: string; type: 'audio' | 'video'; participants: string[]; groupConvId?: string }) => void;
  onOpenNewChat: () => void;
}

interface StagedImage {
  id: string;
  file: File;
  previewUrl: string;
  progress: number;
  status: 'uploading' | 'ready' | 'error';
  uploaded?: Attachment;
  error?: string;
}

const HOVER_EMOJIS = ['👍', '❤️', '😂', '😮', '🎉', '🔥'];
const MORE_REACTION_EMOJIS = [
  '👍', '👎', '❤️', '🧡', '💛', '💚', '💙', '💜', '😂', '🤣', '😊', '😍', '🤩', '🥳',
  '😮', '😢', '😭', '😡', '🤔', '🫡', '👏', '🙌', '🤝', '🙏', '🔥', '✨', '🚀', '💯',
  '🎉', '🎊', '👀', '✅', '❌', '⚡', '💡', '☕', '💻', '📌', '🏆', '🫶',
];
const ALL_EMOJIS = MORE_REACTION_EMOJIS;
const GIFS = [
  { title: 'Celebrate', tags: 'party happy yay birthday congrats', url: 'https://media.giphy.com/media/l0MYt5jPR6QX5pnqM/giphy.gif' },
  { title: 'Happy Birthday', tags: 'birthday cake party celebration', url: 'https://media.giphy.com/media/g5R9dok94mrIvplmZd/giphy.gif' },
  { title: 'Birthday Party', tags: 'birthday fireworks happy', url: 'https://media.giphy.com/media/feio2yIUMtdqWjRiaF/giphy.gif' },
  { title: 'Thumbs Up', tags: 'ok yes good approve', url: 'https://media.giphy.com/media/111ebonMs90YLu/giphy.gif' },
  { title: 'High Five', tags: 'teamwork congrats nice', url: 'https://media.giphy.com/media/bp0fLZr8kFz4Q/giphy.gif' },
  { title: 'Mind Blown', tags: 'wow amazing shocked', url: 'https://media.giphy.com/media/xT0xeJpnrWC4XWblEk/giphy.gif' },
  { title: 'Coffee', tags: 'morning break tired', url: 'https://media.giphy.com/media/3o6ZtpRoYe9wbyfcBi/giphy.gif' },
  { title: 'Ship It', tags: 'launch deploy rocket', url: 'https://media.giphy.com/media/13HgwGsXF0aiGY/giphy.gif' },
  { title: 'Applause', tags: 'clap bravo awesome', url: 'https://media.giphy.com/media/7rj2ZgttvgomY/giphy.gif' },
  { title: 'Thank You', tags: 'thanks appreciate grateful', url: 'https://media.giphy.com/media/3oEdva9BUHPIs2SkGk/giphy.gif' },
  { title: 'Yes!', tags: 'win success excited', url: 'https://media.giphy.com/media/nXxOjZrbnbRxS/giphy.gif' },
  { title: 'Laughing', tags: 'lol haha funny', url: 'https://media.giphy.com/media/10JhviFuU2gWD6/giphy.gif' },
  { title: 'Working Hard', tags: 'coding typing busy', url: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.gif' },
  { title: 'Good Morning', tags: 'hi hello wave', url: 'https://media.giphy.com/media/3o6ZsYmN5pJeeM0W1q/giphy.gif' },
  { title: 'Thinking', tags: 'hmm idea check', url: 'https://media.giphy.com/media/a5viI92PAF89q/giphy.gif' },
  { title: 'Done!', tags: 'finished mic drop', url: 'https://media.giphy.com/media/l0MYEqEzwMWFCg8rm/giphy.gif' },
  { title: 'Cheers', tags: 'congrats celebrate', url: 'https://media.giphy.com/media/g9582DNuQppxC/giphy.gif' },
  { title: 'Awesome', tags: 'cool great nice', url: 'https://media.giphy.com/media/3ohzdIuqJoo8QdKlnW/giphy.gif' },
  { title: 'Facepalm', tags: 'oops bug error', url: 'https://media.giphy.com/media/3xz2BLBOt13X9AgjEA/giphy.gif' },
  { title: 'Peace Out', tags: 'bye see ya', url: 'https://media.giphy.com/media/42D3CxaINsAFemFuId/giphy.gif' },
];

export const ChatView: React.FC<Props> = ({
  currentUser,
  allUsers,
  e2eePrivateKey,
  conversations,
  activeConvId,
  onSelectConv,
  onRefreshConversations,
  onStartCall,
  activeJoinableCalls = [],
  onRejoinCall,
  onOpenNewChat,
}) => {
  const [filter, setFilter] = useState('');
  const [listFilter, setListFilter] = useState<'all' | 'unread' | 'favorites' | 'unmuted' | 'hidden'>('all');
  const [hiddenConvs, setHiddenConvs] = useState<Conversation[]>([]);
  const [chatPaneWidth, setChatPaneWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('connectors_chat_pane_width'));
      return saved >= 240 && saved <= 380 ? saved : 310;
    } catch {
      return 310;
    }
  });
  const [resizingPane, setResizingPane] = useState(false);
  const [convMenuId, setConvMenuId] = useState<string | null>(null);
  const [showPeoplePopover, setShowPeoplePopover] = useState(false);
  const [showAddPeopleModal, setShowAddPeopleModal] = useState(false);
  const [showGroupInfoModal, setShowGroupInfoModal] = useState(false);
  const groupPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [addPeopleIds, setAddPeopleIds] = useState<string[]>([]);
  const [addPeopleSearch, setAddPeopleSearch] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [decryptedPreviews, setDecryptedPreviews] = useState<Record<string, string>>({});
  const [headerTab, setHeaderTab] = useState<'chat' | 'files' | 'photos'>('chat');
  const [profileModalUser, setProfileModalUser] = useState<User | null>(null);
  const [profileTab, setProfileTab] = useState<'overview' | 'contact'>('overview');
  const [messages, setMessages] = useState<Message[]>([]);
  const messagesCacheRef = useRef<Record<string, Message[]>>({});
  const prefetchingRef = useRef<Set<string>>(new Set());
  const activeConvIdRef = useRef<string | null>(activeConvId);
  activeConvIdRef.current = activeConvId;
  const [draftsByConv, setDraftsByConv] = useState<Record<string, string>>({});
  const text = activeConvId ? draftsByConv[activeConvId] || '' : '';
  const setText = (next: string | ((prev: string) => string)) => {
    if (!activeConvId) return;
    setDraftsByConv((prev) => {
      const current = prev[activeConvId] || '';
      const resolved = typeof next === 'function' ? next(current) : next;
      if (!resolved) {
        const { [activeConvId]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [activeConvId]: resolved };
    });
  };
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [lastReadCutoff, setLastReadCutoff] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [forwardingMsg, setForwardingMsg] = useState<Message | null>(null);
  const [openMenuMsgId, setOpenMenuMsgId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ msg: Message; x: number; y: number } | null>(null);
  const [translatedTextByMsg, setTranslatedTextByMsg] = useState<Record<string, string>>({});
  const [openReactionPickerMsgId, setOpenReactionPickerMsgId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [showEmojis, setShowEmojis] = useState(false);
  const [showGifs, setShowGifs] = useState(false);
  const [showFormatBar, setShowFormatBar] = useState(false);
  const [showMoreFormatMenu, setShowMoreFormatMenu] = useState(false);
  const [showColorMenu, setShowColorMenu] = useState(false);
  const [showSizeMenu, setShowSizeMenu] = useState(false);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [showAiMenu, setShowAiMenu] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<'none' | 'pinned' | 'ai' | 'search'>('none');
  const [aiTab, setAiTab] = useState<'all' | 'tickets' | 'links' | 'docs' | 'notes'>('all');
  const [aiScope, setAiScope] = useState<'all' | 'before_join'>('all');
  const [aiSummary, setAiSummary] = useState<{
    summary: string;
    actionItems: string[];
    links?: Array<{ url: string; sender: string; context: string; messageId?: string; createdAt?: string }>;
    ticketsAndFeedback?: Array<{ sender: string; text: string; tag: string; urls?: string[]; messageId?: string; createdAt?: string }>;
    notes?: Array<{ sender: string; text: string; messageId?: string; createdAt?: string }>;
    docs?: Array<{ name: string; url: string; downloadUrl?: string; senderName?: string; createdAt?: string }>;
    participants?: string[];
    messageCount?: number;
  } | null>(null);
  const [dismissedCatchUpIds, setDismissedCatchUpIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`connectors_dismissed_catchup_${currentUser.id}`);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [aiSuggestions, setAiSuggestions] = useState<string[]>([]);
  const [recording, setRecording] = useState(false);
  const [inChatSearch, setInChatSearch] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<string[]>([]);
  const [searchHasAttachment, setSearchHasAttachment] = useState(false);
  const [gifSearch, setGifSearch] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [autoCorrectOn, setAutoCorrectOn] = useState(true);
  const [ignoredWords, setIgnoredWords] = useState<string[]>([]);
  const [spellPopoverDismissed, setSpellPopoverDismissed] = useState(false);
  const [stagedImages, setStagedImages] = useState<StagedImage[]>([]);
  const [stagedFiles, setStagedFiles] = useState<
    Array<{
      id: string;
      file: File;
      progress: number;
      status: 'uploading' | 'ready' | 'error';
      uploaded?: Attachment;
      error?: string;
    }>
  >([]);
  const [isDragging, setIsDragging] = useState(false);
  const [renamingGroup, setRenamingGroup] = useState(false);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [sendingFiles, setSendingFiles] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState(1);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const justSwitchedConvRef = useRef(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const activeConv = conversations.find((c) => c.id === activeConvId) || null;
  const usersById = React.useMemo(() => {
    const map = new Map<string, User>();
    allUsers.forEach((u) => map.set(u.id, u));
    activeConv?.members.forEach((m) => map.set(m.id, m));
    return map;
  }, [allUsers, activeConv]);

  useEffect(() => {
    let cancelled = false;
    const decryptPreviews = async () => {
      const next: Record<string, string> = {};
      for (const c of conversations) {
        const lm = c.lastMessage;
        if (lm && lm.content && isEncryptedPayload(lm.content)) {
          next[c.id] = await decryptMessage(lm.content, currentUser.id, e2eePrivateKey, usersById);
        }
      }
      if (!cancelled) setDecryptedPreviews(next);
    };
    decryptPreviews();
    return () => {
      cancelled = true;
    };
  }, [conversations, e2eePrivateKey, currentUser.id, usersById]);
  const decryptMsgObj = async (m: Message): Promise<Message> => {
    let content = m.content;
    if (content && isEncryptedPayload(content)) {
      content = await decryptMessage(content, currentUser.id, e2eePrivateKey, usersById);
    }
    let replyTo = m.replyTo;
    if (replyTo && replyTo.content && isEncryptedPayload(replyTo.content)) {
      const decReply = await decryptMessage(replyTo.content, currentUser.id, e2eePrivateKey, usersById);
      replyTo = { ...replyTo, content: decReply };
    }
    return { ...m, content, replyTo };
  };

  const saveInlineEdit = async (msgId: string, rawText: string) => {
    if (!rawText.trim()) return;
    const payload =
      e2eePrivateKey && activeConv && activeConv.type === 'dm'
        ? await encryptMessage(rawText, currentUser.id, e2eePrivateKey, activeConv.members)
        : rawText;
    await api.editMessage(msgId, payload);
  };

  const getConvTitle = (c: Conversation) => {
    if (c.type === 'group') return c.name || 'Group Chat';
    const other = c.members.find((m) => m.id !== currentUser.id);
    return other?.name || 'Direct Message';
  };

  const getOtherMember = (c: Conversation) => c.members.find((m) => m.id !== currentUser.id);

  useEffect(() => {
    const closeMenu = () => {
      setOpenMenuMsgId(null);
      setContextMenu(null);
      setOpenReactionPickerMsgId(null);
      setConvMenuId(null);
      setShowPeoplePopover(false);
      setShowEmojis(false);
      setShowGifs(false);
      setShowAiMenu(false);
      setShowMoreFormatMenu(false);
      setShowColorMenu(false);
      setShowSizeMenu(false);
    };
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  useEffect(() => {
    if (!activeConvId) return;
    let cancelled = false;

    // Reset composer reply/staged state and focus composer when switching chats
    setReplyTo(null);
    setEditingMsgId(null);
    setStagedFiles([]);
    setStagedImages([]);
    setTypingUsers([]);
    setMentionQuery(null);
    setShowAiMenu(false);
    setShowEmojis(false);
    setShowGifs(false);
    setHeaderTab('chat');
    const currentConv = conversations.find((c) => c.id === activeConvId);
    setLastReadCutoff(currentConv && currentConv.unread_count > 0 ? ((currentConv as any).last_read_at || null) : null);
    requestAnimationFrame(() => composerRef.current?.focus());

    // Instant switch from in-memory cache (0ms), then silent background refresh
    const cached = messagesCacheRef.current[activeConvId];
    if (cached) {
      setMessages(cached);
    } else {
      setMessages([]);
    }
    setAiSummary(null);
    setAiSuggestions([]);

    const load = async () => {
      const res = await api.getMessages(activeConvId);
      const decrypted = await Promise.all((res.messages as Message[]).map(decryptMsgObj));
      messagesCacheRef.current[activeConvId] = decrypted;
      if (!cancelled) {
        setMessages(decrypted);
        api.markConversationRead(activeConvId).then(onRefreshConversations).catch(() => {});
      }
    };
    load();

    const sock = getSocket();
    sock?.emit('conversation:join', activeConvId);

    const onNew = async (rawMsg: Message) => {
      if (rawMsg.conversation_id === activeConvId) {
        const msg = await decryptMsgObj(rawMsg);
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.sender_id !== currentUser.id) {
          api.markConversationRead(activeConvId).then(onRefreshConversations).catch(() => {});
        }
      }
    };

    const onUpdated = async (rawMsg: Message) => {
      if (rawMsg.conversation_id === activeConvId) {
        const msg = await decryptMsgObj(rawMsg);
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
        onRefreshConversations();
      }
    };

    const onTyping = (data: { conversationId?: string; userId: string; isTyping: boolean }) => {
      if (data.conversationId === activeConvId && data.userId !== currentUser.id) {
        setTypingUsers((prev) =>
          data.isTyping ? Array.from(new Set([...prev, data.userId])) : prev.filter((id) => id !== data.userId)
        );
      }
    };

    sock?.on('message:new', onNew);
    sock?.on('message:updated', onUpdated);
    sock?.on('typing:update', onTyping);

    return () => {
      cancelled = true;
      sock?.off('message:new', onNew);
      sock?.off('message:updated', onUpdated);
      sock?.off('typing:update', onTyping);
    };
  }, [activeConvId, currentUser.id, e2eePrivateKey]);

  // Keep cache in sync with live message updates for the active conversation
  useEffect(() => {
    if (activeConvId && messages.length > 0) {
      messagesCacheRef.current[activeConvId] = messages;
    }
  }, [activeConvId, messages]);

  const prefetchConversation = async (convId: string) => {
    if (!convId || messagesCacheRef.current[convId] || prefetchingRef.current.has(convId)) return;
    prefetchingRef.current.add(convId);
    try {
      const res = await api.getMessages(convId);
      const decrypted = await Promise.all((res.messages as Message[]).map(decryptMsgObj));
      messagesCacheRef.current[convId] = decrypted;
    } catch {
      // ignore prefetch errors
    } finally {
      prefetchingRef.current.delete(convId);
    }
  };

  // Pre-warm top 6 conversations in background so first-click switching is instant
  useEffect(() => {
    if (conversations.length === 0) return;
    const timer = window.setTimeout(() => {
      conversations.slice(0, 6).forEach((c) => {
        if (c.id !== activeConvIdRef.current) {
          void prefetchConversation(c.id);
        }
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [conversations.length, e2eePrivateKey]);

  useEffect(() => {
    justSwitchedConvRef.current = true;
  }, [activeConvId]);

  useEffect(() => {
    if (messages.length === 0) return;
    if (justSwitchedConvRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'auto' });
      justSwitchedConvRef.current = false;
    } else {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length]);

  const updateComposerText = (next: string) => {
    if (next !== text) {
      setUndoStack((prev) => [...prev.slice(-29), text]);
      setRedoStack([]);
    }
    setText(next);
  };

  const handleTyping = (val: string) => {
    updateComposerText(val);
    setSpellPopoverDismissed(false);
    const match = val.match(/(?:^|\s)@([a-zA-Z0-9_ ]*)$/);
    if (match) {
      setMentionQuery(match[1].toLowerCase());
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
    }

    const sock = getSocket();
    if (!activeConvId || !sock) return;
    sock.emit('typing:start', { conversationId: activeConvId });
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      sock.emit('typing:stop', { conversationId: activeConvId });
    }, 1500);
  };

  const mentionCandidates =
    mentionQuery !== null && activeConv
      ? [
          ...activeConv.members.filter((m) => m.id !== currentUser.id),
          ...(activeConv.type === 'group'
            ? [{ id: 'everyone', name: 'everyone', avatar_color: '#2B6CB0', title: 'Notify all members', status: 'online' as const }]
            : []),
        ].filter((u) => u.name.toLowerCase().includes(mentionQuery))
      : [];

  const insertMention = (name: string) => {
    const updated = text.replace(/(?:^|\s)@([a-zA-Z0-9_ ]*)$/, (full) => {
      const leadingSpace = full.startsWith(' ') ? ' ' : '';
      return `${leadingSpace}@${name} `;
    });
    setText(updated);
    setMentionQuery(null);
  };

  const stageImageFiles = (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    const others = files.filter((f) => !f.type.startsWith('image/'));
    if (imgs.length > 0) {
      const next: StagedImage[] = imgs.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        progress: 0,
        status: 'uploading',
      }));
      setStagedImages((prev) => [...prev, ...next]);
      const convTarget = activeConvId || undefined;
      for (const item of next) {
        api
          .uploadFile(item.file, item.file.name || `pasted-image-${Date.now()}.png`, {
            conversationId: convTarget,
            onProgress: (pct) => {
              setStagedImages((prev) => prev.map((x) => (x.id === item.id ? { ...x, progress: pct } : x)));
            },
          })
          .then((res) => {
            const f = res.file;
            const uploaded: Attachment = {
              id: f.id,
              name: f.original_name,
              mimeType: f.mime_type,
              size: f.size,
              url: resolveApiUrl(`/api/files/${f.id}/preview?token=${getToken()}`),
              downloadUrl: resolveApiUrl(`/api/files/${f.id}/download?token=${getToken()}`),
            };
            setStagedImages((prev) =>
              prev.map((x) => (x.id === item.id ? { ...x, progress: 100, status: 'ready', uploaded } : x))
            );
          })
          .catch((err) => {
            setStagedImages((prev) =>
              prev.map((x) =>
                x.id === item.id
                  ? { ...x, status: 'error', error: err instanceof Error ? err.message : 'Upload failed' }
                  : x
              )
            );
          });
      }
    }
    if (others.length > 0) {
      const nextFiles = others.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        progress: 0,
        status: 'uploading' as const,
      }));
      setStagedFiles((prev) => [...prev, ...nextFiles]);
      const convTarget = activeConvId || undefined;
      for (const item of nextFiles) {
        api
          .uploadFile(item.file, item.file.name, {
            conversationId: convTarget,
            onProgress: (pct) => {
              setStagedFiles((prev) => prev.map((x) => (x.id === item.id ? { ...x, progress: pct } : x)));
            },
          })
          .then((res) => {
            const f = res.file;
            const uploaded: Attachment = {
              id: f.id,
              name: f.original_name,
              mimeType: f.mime_type,
              size: f.size,
              url: resolveApiUrl(`/api/files/${f.id}/preview?token=${getToken()}`),
              downloadUrl: resolveApiUrl(`/api/files/${f.id}/download?token=${getToken()}`),
            };
            setStagedFiles((prev) =>
              prev.map((x) => (x.id === item.id ? { ...x, progress: 100, status: 'ready', uploaded } : x))
            );
          })
          .catch((err) => {
            setStagedFiles((prev) =>
              prev.map((x) =>
                x.id === item.id
                  ? { ...x, status: 'error', error: err instanceof Error ? err.message : 'Upload failed' }
                  : x
              )
            );
          });
      }
    }
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const startReply = (msg: Message) => {
    setReplyTo(msg);
    requestAnimationFrame(() => composerRef.current?.focus());
  };

  const removeStagedFile = (id: string) => {
    setStagedFiles((prev) => prev.filter((x) => x.id !== id));
  };

  const removeStagedImage = (id: string) => {
    setStagedImages((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((x) => x.id !== id);
    });
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items || []);
    const pastedFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      stageImageFiles(pastedFiles);
      return;
    }

    const pastedText = e.clipboardData?.getData('text/plain');
    if (pastedText && !pastedText.includes('```')) {
      const detectedLang = detectCodeLanguage(pastedText);
      if (detectedLang) {
        e.preventDefault();
        const formattedBlock = `\`\`\`${detectedLang}\n${pastedText.trim()}\n\`\`\``;
        setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${formattedBlock}` : formattedBlock));
      }
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeConvId) return;
    if (!text.trim() && stagedImages.length === 0 && stagedFiles.length === 0) return;

    const caption = text.trim();
    const replyId = replyTo?.id;
    setLastReadCutoff(null);

    if (stagedFiles.length > 0) {
      if (stagedFiles.some((f) => f.status === 'uploading')) return;
      if (stagedFiles.some((f) => f.status === 'error')) {
        alert('One or more files failed to upload. Remove the failed file and try again.');
        return;
      }
      setSendingFiles(true);
      try {
        const uploadedFiles: Attachment[] = [];
        for (const item of stagedFiles) {
          if (item.uploaded) {
            uploadedFiles.push(item.uploaded);
          } else {
            const res = await api.uploadFile(item.file, item.file.name, { conversationId: activeConvId });
            const f = res.file;
            uploadedFiles.push({
              id: f.id,
              name: f.original_name,
              mimeType: f.mime_type,
              size: f.size,
              url: resolveApiUrl(`/api/files/${f.id}/preview?token=${getToken()}`),
              downloadUrl: resolveApiUrl(`/api/files/${f.id}/download?token=${getToken()}`),
            });
          }
        }

        const isSingleVideo = stagedFiles.length === 1 && stagedFiles[0].file.type.startsWith('video/');
        setStagedFiles([]);
        if (stagedImages.length === 0) {
          setText('');
          setReplyTo(null);
        }

        await api.sendMessage(activeConvId, {
          content: caption,
          type: isSingleVideo ? 'video' : 'file',
          attachments: uploadedFiles,
          replyToId: replyId,
        });
        onRefreshConversations();
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Failed to upload file. Please try again.');
        return;
      } finally {
        setSendingFiles(false);
      }
      if (stagedImages.length === 0) return;
    }

    if (stagedImages.length > 0) {
      if (stagedImages.some((img) => img.status === 'uploading')) return;
      if (stagedImages.some((img) => img.status === 'error')) {
        alert('One or more images failed to upload. Remove the failed image and try again.');
        return;
      }
      setSendingFiles(true);
      try {
        const uploadedAttachments: Attachment[] = [];
        for (const item of stagedImages) {
          if (item.uploaded) {
            uploadedAttachments.push(item.uploaded);
          } else {
            const res = await api.uploadFile(item.file, item.file.name || `pasted-image-${Date.now()}.png`, {
              conversationId: activeConvId,
            });
            const f = res.file;
            uploadedAttachments.push({
              id: f.id,
              name: f.original_name,
              mimeType: f.mime_type,
              size: f.size,
              url: resolveApiUrl(`/api/files/${f.id}/preview?token=${getToken()}`),
              downloadUrl: resolveApiUrl(`/api/files/${f.id}/download?token=${getToken()}`),
            });
          }
          URL.revokeObjectURL(item.previewUrl);
        }

        setText('');
        setStagedImages([]);
        setReplyTo(null);

        await api.sendMessage(activeConvId, {
          content: stagedFiles.length === 0 ? caption : '',
          type: 'image',
          attachments: uploadedAttachments,
          replyToId: replyId,
        });
        onRefreshConversations();
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Failed to upload image. Please try again.');
      } finally {
        setSendingFiles(false);
      }
      return;
    }

    const content = text;
    setText('');
    setReplyTo(null);
    getSocket()?.emit('typing:stop', { conversationId: activeConvId });

    const payloadContent =
      e2eePrivateKey && activeConv && activeConv.type === 'dm'
        ? await encryptMessage(content, currentUser.id, e2eePrivateKey, activeConv.members)
        : content;

    await api.sendMessage(activeConvId, {
      content: payloadContent,
      type: 'text',
      replyToId: replyTo?.id,
    });
    onRefreshConversations();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !activeConvId) return;
    stageImageFiles(files);
    e.target.value = '';
  };

  const toggleVoiceRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        if (activeConvId && blob.size > 0) {
          const res = await api.uploadFile(blob, `voice-${Date.now()}.webm`, { conversationId: activeConvId });
          await api.sendMessage(activeConvId, {
            content: 'Voice message',
            type: 'voice',
            attachments: [
              {
                id: res.file.id,
                name: 'Voice message',
                mimeType: 'audio/webm',
                size: res.file.size,
                url: resolveApiUrl(`/api/files/${res.file.id}/preview?token=${getToken()}`),
              },
            ],
          });
          onRefreshConversations();
        }
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      alert('Microphone permission is required to record voice messages.');
    }
  };

  const sendGif = async (gifUrl: string, title: string) => {
    if (!activeConvId) return;
    setShowGifs(false);
    await api.sendMessage(activeConvId, {
      content: title,
      type: 'gif',
      attachments: [{ name: title, mimeType: 'image/gif', size: 0, url: gifUrl }],
    });
    onRefreshConversations();
  };

  const copyMessageText = async (msg: Message) => {
    await navigator.clipboard.writeText(msg.content || msg.attachments.map((a) => a.name).join(', '));
    setCopiedMsgId(msg.id);
    setTimeout(() => setCopiedMsgId(null), 1800);
  };

  const downloadAllAttachments = async (attachments: Attachment[]) => {
    for (const att of attachments) {
      const url = resolveApiUrl(att.downloadUrl || att.url);
      try {
        const res = await fetch(url);
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = att.name || 'download';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
      } catch {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      await new Promise((r) => setTimeout(r, 180));
    }
  };

  const addedMeMsg =
    activeConv?.type === 'group'
      ? [...messages]
          .reverse()
          .find((m) => m.type === 'system' && m.content.includes(`added ${currentUser.name} to the group`))
      : undefined;

  const removedMeMsg = addedMeMsg
    ? [...messages]
        .reverse()
        .find(
          (m) =>
            m.type === 'system' &&
            m.content.includes(`removed ${currentUser.name} from the group`) &&
            new Date(m.created_at).getTime() <= new Date(addedMeMsg.created_at).getTime()
        )
    : undefined;

  const loadAiSummary = async (scopeOverride?: 'all' | 'before_join') => {
    if (!activeConvId) return;
    const scope = scopeOverride ?? (addedMeMsg ? 'before_join' : 'all');
    setAiScope(scope);
    setDrawer('ai');
    setAiSummary(null);

    const endCutoff = scope === 'before_join' && addedMeMsg ? new Date(addedMeMsg.created_at).getTime() : null;
    const startCutoff = scope === 'before_join' && removedMeMsg ? new Date(removedMeMsg.created_at).getTime() : null;
    const inCatchUpWindow = (iso: string) => {
      const ts = new Date(iso).getTime();
      if (endCutoff !== null && ts > endCutoff) return false;
      if (startCutoff !== null && ts < startCutoff) return false;
      return true;
    };

    const scopedMessages = endCutoff !== null ? messages.filter((m) => inCatchUpWindow(m.created_at)) : messages;

    const readable = scopedMessages
      .filter((m) => !m.is_deleted && m.type !== 'system' && m.content)
      .map((m) => ({
        id: m.id,
        sender: m.sender?.name || 'Member',
        content: m.content,
        createdAt: m.created_at,
      }));
    const pinnedItems = scopedMessages
      .filter((m) => !m.is_deleted && m.is_pinned && m.content)
      .map((m) => ({
        id: m.id,
        sender: m.sender?.name || 'Member',
        text: m.content,
        createdAt: m.created_at,
      }));
    const scopedDocs = (endCutoff !== null ? sharedFilesInChat.filter((f) => inCatchUpWindow(f.createdAt)) : sharedFilesInChat).map((f) => ({
      name: f.name,
      url: f.url,
      downloadUrl: f.downloadUrl,
      senderName: f.senderName,
      createdAt: f.createdAt,
    }));
    const res = await api.aiSummarize(activeConvId, undefined, readable, { pinnedItems, docs: scopedDocs });
    setAiSummary(res);
  };

  const renderSummaryTextWithLinks = (val: string) =>
    val.split(/(https?:\/\/[^\s<>"')`]+)/gi).map((part, idx) =>
      /^https?:\/\//i.test(part) ? (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          style={{ color: 'var(--brand-primary)', textDecoration: 'underline', fontWeight: 600 }}
        >
          {part}
        </a>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      )
    );

  const formatSummaryTime = (iso?: string) => {
    if (!iso) return '';
    return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
  };

  const scrollToAndHighlightMessage = (messageId: string) => {
    msgRefs.current[messageId]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((cur) => (cur === messageId ? null : cur));
    }, 2600);
  };

  const jumpToSummaryMessage = (messageId?: string) => {
    if (!messageId) return;
    setDrawer('none');
    setHeaderTab('chat');
    requestAnimationFrame(() => {
      scrollToAndHighlightMessage(messageId);
    });
  };

  const loadAiSuggestions = async () => {
    if (!activeConvId) return;
    const latestIncoming = [...messages].reverse().find((m) => !m.is_deleted && m.sender_id !== currentUser.id && m.content);
    const latestAny = [...messages].reverse().find((m) => !m.is_deleted && m.content);
    const lastText = latestIncoming?.content || latestAny?.content || '';
    const res = await api.aiSuggest(activeConvId, undefined, lastText, text);
    setAiSuggestions(res.suggestions);
  };

  useEffect(() => {
    if (listFilter !== 'hidden') return;
    api.getConversations(true).then((r) => setHiddenConvs(r.conversations)).catch(() => {});
  }, [listFilter, conversations]);

  const sourceConvs = listFilter === 'hidden' ? hiddenConvs : conversations;
  const filteredConvs = sourceConvs.filter((c) => {
    const matchesText = getConvTitle(c).toLowerCase().includes(filter.toLowerCase());
    if (!matchesText) return false;
    if (listFilter === 'unread') return c.unread_count > 0;
    if (listFilter === 'favorites') return Boolean(c.is_favorite);
    if (listFilter === 'unmuted') return !c.muted;
    return true;
  });

  const favConvs = filteredConvs.filter((c) => c.is_favorite);
  const regularConvs = filteredConvs.filter((c) => !c.is_favorite);

  const openUserProfile = (u: Partial<User> & { id: string; name: string }) => {
    const full = usersById.get(u.id);
    setProfileModalUser(
      full || {
        id: u.id,
        name: u.name,
        email: u.email || `${u.name.toLowerCase().replace(/\s+/g, '.')}@connectors.io`,
        avatar_color: u.avatar_color || '#2B6CB0',
        title: u.title || 'Team Member',
        department: u.department || 'Workspace',
        status: u.status || 'online',
        custom_status: u.custom_status || '',
        theme: 'light',
      }
    );
  };

  const sharedFilesInChat = messages.flatMap((m) =>
    m.attachments
      .filter((a) => !a.mimeType?.startsWith('image/') && m.type !== 'gif')
      .map((a) => ({ ...a, senderName: m.sender.name, createdAt: m.created_at }))
  );

  const sharedPhotosInChat = messages.flatMap((m) =>
    m.attachments
      .filter((a) => a.mimeType?.startsWith('image/') || m.type === 'gif')
      .map((a) => ({ ...a, messageId: m.id, senderName: m.sender.name, createdAt: m.created_at }))
  );

  const lightboxPhotos = sharedPhotosInChat.map((p) => resolveApiUrl(p.url));
  const lightboxIdx = lightboxUrl ? lightboxPhotos.indexOf(lightboxUrl) : -1;
  const currentLightboxPhoto = lightboxIdx >= 0 ? sharedPhotosInChat[lightboxIdx] : null;

  useEffect(() => {
    setLightboxZoom(1);
  }, [lightboxUrl]);

  useEffect(() => {
    if (!lightboxUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxUrl(null);
      } else if (e.key === 'ArrowLeft' && lightboxPhotos.length > 1) {
        e.preventDefault();
        const cur = lightboxIdx >= 0 ? lightboxIdx : 0;
        setLightboxUrl(lightboxPhotos[(cur - 1 + lightboxPhotos.length) % lightboxPhotos.length]);
      } else if (e.key === 'ArrowRight' && lightboxPhotos.length > 1) {
        e.preventDefault();
        const cur = lightboxIdx >= 0 ? lightboxIdx : 0;
        setLightboxUrl(lightboxPhotos[(cur + 1) % lightboxPhotos.length]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxUrl, lightboxIdx, lightboxPhotos.length]);

  const searchResults =
    inChatSearch.trim() || searchHasAttachment
      ? messages.filter(
          (m) =>
            !m.is_deleted &&
            (!searchHasAttachment || m.attachments.length > 0) &&
            (!inChatSearch.trim() || m.content.toLowerCase().includes(inChatSearch.toLowerCase()))
        )
      : [];

  const highlightSearch = (content: string, q: string) => {
    if (!q.trim()) return content;
    const esc = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return content.split(new RegExp(`(${esc})`, 'gi')).map((part, i) =>
      part.toLowerCase() === q.toLowerCase() ? (
        <mark key={i} style={{ background: '#FDE68A', color: '#0F172A', borderRadius: 2, padding: '0 2px' }}>
          {part}
        </mark>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    );
  };

  const spellingSuggestions = React.useMemo(
    () => (autoCorrectOn ? findSpellingSuggestions(text, ignoredWords) : []),
    [text, autoCorrectOn, ignoredWords]
  );
  const activeSpell = !spellPopoverDismissed && spellingSuggestions.length > 0 ? spellingSuggestions[spellingSuggestions.length - 1] : null;

  const applySpellingSuggestion = (suggestion: string, start: number, end: number) => {
    setText((prev) => prev.slice(0, start) + suggestion + prev.slice(end));
  };

  const hasRichBackdrop =
    text.includes('@') ||
    /\*\*[^*\n]+\*\*|\*[^*\n]+\*|__[^_\n]+__|~~[^~\n]+~~|==[^=\n]+==|\[color:#[0-9a-fA-F]{3,6}\]|\[size:(?:sm|lg)\]/.test(
      text
    );

  const renderComposerBackdrop = (val: string) => {
    if (!val) return null;
    const mentionNames = activeConv
      ? [...activeConv.members.map((m) => m.name), 'everyone']
      : [];
    const escapedNames = mentionNames
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .map((n) => `@${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
    const mentionAlt = escapedNames.length > 0 ? `${escapedNames.join('|')}|` : '';
    const pattern = new RegExp(
      `(${mentionAlt}\\*\\*[^*\\n]+\\*\\*|\\*[^*\\n]+\\*|__[^_\\n]+__|~~[^~\\n]+~~|==[^=\\n]+==|\\[color:#[0-9a-fA-F]{3,6}\\][^\\n]+?\\[/color\\]|\\[size:(?:sm|lg)\\][^\\n]+?\\[/size\\]|@[A-Za-z0-9_]+)`,
      'g'
    );

    return val.split(pattern).map((part, i) => {
      if (!part) return null;
      if (part.startsWith('@')) {
        return (
          <span key={i} className="mention-token-highlight" style={{ fontWeight: 400 }}>
            {part}
          </span>
        );
      }
      if (part.startsWith('==') && part.endsWith('==') && part.length > 4) {
        const inner = part.slice(2, -2);
        const colorIn = inner.match(/^\[color:(#[0-9a-fA-F]{3,6})\]([\s\S]+)\[\/color\]$/);
        return (
          <span key={i} style={{ background: '#FEF08A', color: '#0F172A', borderRadius: 3 }}>
            <span style={{ opacity: 0.25 }}>==</span>
            {colorIn ? (
              <>
                <span style={{ opacity: 0.25 }}>{`[color:${colorIn[1]}]`}</span>
                <span style={{ color: colorIn[1] }}>{colorIn[2]}</span>
                <span style={{ opacity: 0.25 }}>[/color]</span>
              </>
            ) : (
              inner
            )}
            <span style={{ opacity: 0.25 }}>==</span>
          </span>
        );
      }
      const cMatch = part.match(/^\[color:(#[0-9a-fA-F]{3,6})\]([\s\S]+)\[\/color\]$/);
      if (cMatch) {
        return (
          <span key={i}>
            <span style={{ opacity: 0.25 }}>{`[color:${cMatch[1]}]`}</span>
            <span style={{ color: cMatch[1] }}>{cMatch[2]}</span>
            <span style={{ opacity: 0.25 }}>[/color]</span>
          </span>
        );
      }
      const sMatch = part.match(/^\[size:(sm|lg)\]([\s\S]+)\[\/size\]$/);
      if (sMatch) {
        return (
          <span key={i}>
            <span style={{ opacity: 0.25 }}>{`[size:${sMatch[1]}]`}</span>
            <span style={{ background: 'var(--brand-soft)', borderRadius: 3 }}>{sMatch[2]}</span>
            <span style={{ opacity: 0.25 }}>[/size]</span>
          </span>
        );
      }
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <span key={i}>
            <span style={{ opacity: 0.35 }}>**</span>
            <span style={{ textShadow: '0 0 0.65px currentColor', background: 'rgba(79, 70, 229, 0.08)', borderRadius: 3 }}>
              {part.slice(2, -2)}
            </span>
            <span style={{ opacity: 0.35 }}>**</span>
          </span>
        );
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return (
          <span key={i}>
            <span style={{ opacity: 0.35 }}>*</span>
            <em>{part.slice(1, -1)}</em>
            <span style={{ opacity: 0.35 }}>*</span>
          </span>
        );
      }
      if (part.startsWith('__') && part.endsWith('__') && part.length > 4) {
        return (
          <span key={i}>
            <span style={{ opacity: 0.35 }}>__</span>
            <u>{part.slice(2, -2)}</u>
            <span style={{ opacity: 0.35 }}>__</span>
          </span>
        );
      }
      if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
        return (
          <span key={i}>
            <span style={{ opacity: 0.35 }}>~~</span>
            <s>{part.slice(2, -2)}</s>
            <span style={{ opacity: 0.35 }}>~~</span>
          </span>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  const formatDateSeparator = (iso: string) => {
    const d = new Date(iso);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfMsgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((startOfToday - startOfMsgDay) / 86400000);
    const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });

    if (diffDays === 0) return `Today ${timeStr}`;
    if (diffDays === 1) return `Yesterday ${timeStr}`;
    if (diffDays > 1 && diffDays < 7) {
      return `${d.toLocaleDateString(undefined, { weekday: 'long' })} ${timeStr}`;
    }
    return `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })} ${timeStr}`;
  };

  const renderMessageContent = (content: string, mine: boolean) => {
    if (!content) return null;
    const segments = splitMessageSegments(content);

    return segments.map((seg, sIdx) => {
      if (seg.kind === 'code') {
        const codeLines = seg.content.split('\n');
        return (
          <div
            key={`code-${sIdx}`}
            style={{
              margin: '6px 0',
              borderRadius: 10,
              overflow: 'hidden',
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              textAlign: 'left',
              width: '100%',
              maxWidth: '100%',
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '6px 12px',
                background: 'var(--bg-subtle)',
                borderBottom: '1px solid var(--border-subtle)',
                fontSize: 12,
                fontWeight: 700,
                color: 'var(--text-secondary)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Code2 size={14} color="var(--brand-primary)" /> {seg.lang}
              </span>
              <button
                type="button"
                className="btn-icon"
                style={{ width: 24, height: 24 }}
                onClick={() => navigator.clipboard.writeText(seg.content)}
                title="Copy code"
              >
                <Copy size={13} />
              </button>
            </div>
            <div
              style={{
                padding: '10px 12px',
                overflowX: 'auto',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                fontSize: 12.5,
                lineHeight: 1.55,
              }}
            >
              {codeLines.map((line, lIdx) => (
                <div key={lIdx} style={{ display: 'flex', gap: 14 }}>
                  <span style={{ color: 'var(--text-muted)', userSelect: 'none', minWidth: 20, textAlign: 'right' }}>
                    {lIdx + 1}
                  </span>
                  <span style={{ whiteSpace: 'pre' }}>{line}</span>
                </div>
              ))}
            </div>
          </div>
        );
      }

      // Render Markdown tables and horizontal rules cleanly
      const lines = seg.content.split('\n');
      const hasTable = lines.some((l) => l.trim().startsWith('|') && l.trim().endsWith('|'));
      if (hasTable) {
        const tableRows = lines.filter((l) => l.trim().startsWith('|') && l.trim().endsWith('|') && !/^\|[\s-|:]+\|$/.test(l.trim()));
        const nonTable = lines.filter((l) => !(l.trim().startsWith('|') && l.trim().endsWith('|'))).join('\n');
        return (
          <React.Fragment key={`tbl-${sIdx}`}>
            {nonTable && <div>{nonTable}</div>}
            <table
              style={{
                borderCollapse: 'collapse',
                margin: '6px 0',
                fontSize: 12.5,
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                borderRadius: 6,
                overflow: 'hidden',
              }}
            >
              <tbody>
                {tableRows.map((row, rIdx) => {
                  const cells = row.trim().slice(1, -1).split('|').map((c) => c.trim());
                  return (
                    <tr key={rIdx} style={{ background: rIdx === 0 ? 'var(--bg-subtle)' : 'transparent', fontWeight: rIdx === 0 ? 700 : 400 }}>
                      {cells.map((cell, cIdx) => (
                        <td key={cIdx} style={{ border: '1px solid var(--border-subtle)', padding: '5px 10px' }}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </React.Fragment>
        );
      }

      const tokenRegex =
        /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|__[^_\n]+__|~~[^~\n]+~~|==[^=\n]+==|\[color:#[0-9a-fA-F]{3,6}\][^\n]+?\[\/color\]|\[size:(?:sm|lg)\][^\n]+?\[\/size\]|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|`[^`\n]+`|@[A-Za-z0-9_]+(?:\s[A-Za-z0-9_]+)?|https?:\/\/[^\s]+)/g;
      const parts = seg.content.split(tokenRegex);
      return (
        <React.Fragment key={`txt-${sIdx}`}>
          {parts.map((part, idx) => {
            if (!part) return null;
            if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
              return <strong key={idx}>{part.slice(2, -2)}</strong>;
            }
            if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
              return <em key={idx}>{part.slice(1, -1)}</em>;
            }
            if (part.startsWith('__') && part.endsWith('__') && part.length > 4) {
              return <u key={idx}>{part.slice(2, -2)}</u>;
            }
            if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
              return <s key={idx}>{part.slice(2, -2)}</s>;
            }
            if (part.startsWith('==') && part.endsWith('==') && part.length > 4) {
              const inner = part.slice(2, -2);
              const nestedColor = inner.match(/^\[color:(#[0-9a-fA-F]{3,6})\]([\s\S]+)\[\/color\]$/);
              return (
                <mark key={idx} style={{ background: '#FDE047', color: nestedColor ? nestedColor[1] : '#0F172A', padding: '0 3px', borderRadius: 3, fontWeight: nestedColor ? 600 : undefined }}>
                  {nestedColor ? nestedColor[2] : inner}
                </mark>
              );
            }
            const colorMatch = part.match(/^\[color:(#[0-9a-fA-F]{3,6})\]([\s\S]+)\[\/color\]$/);
            if (colorMatch) {
              return (
                <span key={idx} style={{ color: colorMatch[1], fontWeight: 600 }}>
                  {colorMatch[2]}
                </span>
              );
            }
            const sizeMatch = part.match(/^\[size:(sm|lg)\]([\s\S]+)\[\/size\]$/);
            if (sizeMatch) {
              return (
                <span key={idx} style={{ fontSize: sizeMatch[1] === 'lg' ? '1.22em' : '0.84em' }}>
                  {sizeMatch[2]}
                </span>
              );
            }
            const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
            if (linkMatch) {
              return (
                <a
                  key={idx}
                  href={linkMatch[2]}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: mine ? '#BAE6FD' : 'var(--brand-primary)', textDecoration: 'underline' }}
                >
                  {linkMatch[1]}
                </a>
              );
            }
            if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
              return (
                <code
                  key={idx}
                  style={{
                    fontFamily: 'ui-monospace, monospace',
                    fontSize: '0.9em',
                    padding: '1px 5px',
                    borderRadius: 4,
                    background: mine ? 'rgba(255,255,255,0.2)' : 'var(--bg-subtle)',
                  }}
                >
                  {part.slice(1, -1)}
                </code>
              );
            }
            if (/^https?:\/\//.test(part)) {
              return (
                <a
                  key={idx}
                  href={part}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: mine ? '#BAE6FD' : 'var(--brand-primary)', textDecoration: 'underline' }}
                >
                  {part}
                </a>
              );
            }
            if (part.startsWith('@')) {
              const mentionText = part.slice(1).trim().toLowerCase();
              const isKnownMention =
                mentionText === 'everyone' ||
                allUsers.some((u) => {
                  const n = u.name.trim().toLowerCase();
                  return n === mentionText || n.split(/\s+/)[0] === mentionText;
                });
              if (isKnownMention) {
                return (
                  <span
                    key={idx}
                    style={{
                      fontWeight: 700,
                      color: mine ? '#3730A3' : 'var(--brand-primary)',
                      background: mine ? '#FFFFFF' : 'var(--brand-soft)',
                      padding: '1px 6px',
                      borderRadius: 5,
                    }}
                  >
                    {part}
                  </span>
                );
              }
              return <React.Fragment key={idx}>{part}</React.Fragment>;
            }
            return <React.Fragment key={idx}>{part}</React.Fragment>;
          })}
        </React.Fragment>
      );
    });
  };

  const pinnedMessages = messages.filter((m) => m.is_pinned);

  return (
    <div className={`workspace-body ${activeConvId ? 'has-selection' : 'no-selection'}`}>
      {/* Middle Pane: Conversations (Draggable Width) */}
      <div
        className="middle-pane"
        style={{
          width: chatPaneWidth,
          minWidth: 240,
          maxWidth: 520,
          position: 'relative',
          flexShrink: 0,
        }}
      >
        <div className="pane-header">
          <h2>Chats</h2>
          <button className="btn btn-primary btn-sm" onClick={onOpenNewChat}>
            New
          </button>
        </div>

        <div className="pane-search">
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-muted)' }} />
            <input
              className="input"
              placeholder="Filter conversations..."
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              style={{ paddingLeft: 30, paddingTop: 8, paddingBottom: 8, fontSize: 13 }}
            />
          </div>
          <div style={{ display: 'flex', gap: 5, marginTop: 8, flexWrap: 'wrap' }}>
            {(
              [
                ['all', 'All'],
                ['unread', 'Unread'],
                ['favorites', 'Favourites'],
                ['unmuted', 'Unmuted'],
                ['hidden', 'Hidden'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                className={`btn btn-sm ${listFilter === k ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setListFilter(k)}
                style={{ padding: '4px 9px', fontSize: 11.5 }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="pane-list">
          {favConvs.length > 0 && (
            <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', padding: '4px 8px 2px' }}>
              ▾ Favourites
            </div>
          )}
          {[...favConvs, ...regularConvs].map((c, idx) => {
            const showChatsLabel = favConvs.length > 0 && idx === favConvs.length;
            const other = getOtherMember(c);
            const title = getConvTitle(c);
            const isMenuOpen = convMenuId === c.id;
            return (
              <React.Fragment key={c.id}>
                {showChatsLabel && (
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', padding: '10px 8px 2px' }}>
                    ▾ Chats
                  </div>
                )}
                <div className="conv-row-wrap">
                <button
                  className={`list-item ${c.id === activeConvId ? 'list-item--active' : ''}`}
                  onMouseEnter={() => void prefetchConversation(c.id)}
                  onClick={() => {
                    onSelectConv(c.id);
                    setHeaderTab('chat');
                  }}
                >
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    <Avatar
                      name={title}
                      color={c.type === 'dm' ? other?.avatar_color || c.avatar_color : c.avatar_color}
                      avatarUrl={c.type === 'dm' ? other?.avatar_url : c.avatar_url}
                      size={40}
                      status={c.type === 'dm' ? other?.status : undefined}
                      showPresence={c.type === 'dm'}
                    />
                    {c.muted && (
                      <span
                        title="Muted"
                        style={{
                          position: 'absolute',
                          top: -3,
                          right: -3,
                          width: 20,
                          height: 20,
                          borderRadius: '50%',
                          background: '#475569',
                          border: '2px solid var(--bg-surface)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          pointerEvents: 'none',
                        }}
                      >
                        <BellOff size={12} color="#FFFFFF" strokeWidth={2.4} />
                      </span>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0, paddingRight: 24 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                      <span style={{ fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.is_favorite ? '★ ' : ''}
                        {title}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                        {c.request_status === 'pending' ? (
                          <span className="badge" style={{ background: 'var(--warning)', color: '#fff', fontSize: 10 }}>
                            Request
                          </span>
                        ) : (
                          c.unread_count > 0 && (
                            <span className="badge" style={c.muted ? { background: '#94A3B8' } : undefined}>
                              {c.unread_count}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--text-secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        marginTop: 2,
                      }}
                    >
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        {c.id !== activeConvId && draftsByConv[c.id]?.trim()
                          ? draftsByConv[c.id].trim()
                          : c.lastMessage
                            ? (c.lastMessage.type === 'image' || c.lastMessage.type === 'file') && !c.lastMessage.content
                              ? c.lastMessage.type === 'image'
                                ? `📷 ${c.lastMessage.attachments.length} image(s)`
                                : `📎 ${c.lastMessage.attachments.length} file(s)`
                              : isEncryptedPayload(c.lastMessage.content)
                                ? decryptedPreviews[c.id] || '🔒 Encrypted message'
                                : c.lastMessage.content
                            : 'No messages yet'}
                      </span>
                      {c.id !== activeConvId && draftsByConv[c.id]?.trim() && (
                        <Edit3
                          size={13}
                          color="var(--text-secondary)"
                          style={{ flexShrink: 0 }}
                          aria-label="Unsent draft"
                        />
                      )}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  className={`conv-more-btn ${isMenuOpen ? 'conv-more-btn--open' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setConvMenuId(isMenuOpen ? null : c.id);
                  }}
                  title="Chat options"
                >
                  <MoreHorizontal size={15} />
                </button>

                {isMenuOpen && (
                  <div
                    className="message-more-menu"
                    style={{ top: 44, right: 8, width: 195, zIndex: 55 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="menu-item"
                      onClick={() => {
                        window.open(`${window.location.origin}/?conv=${c.id}`, '_blank');
                        setConvMenuId(null);
                      }}
                    >
                      <ExternalLink size={14} /> Open in new window
                    </button>
                    <button
                      type="button"
                      className="menu-item"
                      onClick={async () => {
                        await api.updateConversation(c.id, { markUnread: true });
                        onRefreshConversations();
                        setConvMenuId(null);
                      }}
                    >
                      <MailOpen size={14} /> Mark as unread
                    </button>
                    <button
                      type="button"
                      className="menu-item"
                      onClick={async () => {
                        await api.updateConversation(c.id, { is_favorite: !c.is_favorite });
                        onRefreshConversations();
                        setConvMenuId(null);
                      }}
                    >
                      <Heart size={14} /> {c.is_favorite ? 'Remove favourite' : 'Favourite'}
                    </button>
                    <button
                      type="button"
                      className="menu-item"
                      onClick={async () => {
                        await api.updateConversation(c.id, { muted: !c.muted });
                        onRefreshConversations();
                        setConvMenuId(null);
                      }}
                    >
                      <BellOff size={14} /> {c.muted ? 'Unmute' : 'Mute'}
                    </button>
                    <button
                      type="button"
                      className="menu-item"
                      onClick={async () => {
                        const nextHidden = !c.is_hidden;
                        await api.updateConversation(c.id, { is_hidden: nextHidden });
                        if (listFilter === 'hidden') {
                          api.getConversations(true).then((r) => setHiddenConvs(r.conversations)).catch(() => {});
                        }
                        onRefreshConversations();
                        setConvMenuId(null);
                      }}
                    >
                      <EyeOff size={14} /> {c.is_hidden ? 'Unhide' : 'Hide'}
                    </button>
                    {c.type === 'group' && (
                      <>
                        <button
                          type="button"
                          className="menu-item"
                          onClick={async () => {
                            await navigator.clipboard.writeText(`${window.location.origin}/?conv=${c.id}`);
                            setConvMenuId(null);
                          }}
                        >
                          <LinkIcon size={14} /> Invite via link
                        </button>
                        <button
                          type="button"
                          className="menu-item menu-item--danger"
                          onClick={async () => {
                            await api.updateConversation(c.id, { removeMemberId: currentUser.id });
                            onRefreshConversations();
                            setConvMenuId(null);
                          }}
                        >
                          <LogOut size={14} /> Leave
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="menu-item menu-item--danger"
                      onClick={async () => {
                        await api.updateConversation(
                          c.id,
                          c.type === 'group' ? { removeMemberId: currentUser.id } : { is_hidden: true }
                        );
                        onRefreshConversations();
                        setConvMenuId(null);
                      }}
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                )}
                </div>
              </React.Fragment>
            );
          })}
        </div>

        {/* Right-edge Resize Handle for Chat List */}
        <div
          role="separator"
          aria-orientation="vertical"
          title="Drag to resize chat list"
          onMouseDown={(e) => {
            e.preventDefault();
            const startX = e.clientX;
            const startWidth = chatPaneWidth;
            setResizingPane(true);
            const onMove = (moveEvent: MouseEvent) => {
              const next = Math.min(380, Math.max(240, startWidth + (moveEvent.clientX - startX)));
              setChatPaneWidth(next);
            };
            const onUp = (upEvent: MouseEvent) => {
              const finalW = Math.min(380, Math.max(240, startWidth + (upEvent.clientX - startX)));
              setResizingPane(false);
              try {
                localStorage.setItem('connectors_chat_pane_width', String(finalW));
              } catch {
                // ignore storage quota
              }
              window.removeEventListener('mousemove', onMove);
              window.removeEventListener('mouseup', onUp);
            };
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
          }}
          style={{
            position: 'absolute',
            top: 0,
            right: -3,
            bottom: 0,
            width: 6,
            cursor: 'col-resize',
            zIndex: 25,
            background: resizingPane ? 'var(--brand-primary)' : 'transparent',
            opacity: resizingPane ? 0.55 : 1,
            transition: 'background 0.15s ease',
          }}
          onMouseEnter={(e) => {
            if (!resizingPane) e.currentTarget.style.background = 'rgba(43, 108, 176, 0.25)';
          }}
          onMouseLeave={(e) => {
            if (!resizingPane) e.currentTarget.style.background = 'transparent';
          }}
        />
      </div>

      {/* Main Chat Pane */}
      <div
        className="main-pane"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const dropped = Array.from(e.dataTransfer?.files || []);
          stageImageFiles(dropped);
        }}
      >
        {isDragging && (
          <div
            style={{
              position: 'absolute',
              inset: 12,
              zIndex: 70,
              borderRadius: 16,
              border: '2.5px dashed var(--brand-primary)',
              background: 'rgba(79, 70, 229, 0.08)',
              backdropFilter: 'blur(2px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              fontWeight: 700,
              fontSize: 16,
              color: 'var(--brand-primary)',
            }}
          >
            Drop files or images here to attach
          </div>
        )}
        {!activeConv ? (
          <div style={{ margin: 'auto', textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
            <h3 style={{ color: 'var(--text-primary)', marginBottom: 8 }}>Select a conversation</h3>
            <p style={{ fontSize: 14 }}>Choose a chat from the left or start a new conversation.</p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="main-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn-icon mobile-back-btn"
                  onClick={() => onSelectConv('')}
                  title="Back to chats"
                >
                  <ArrowLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeConv.type === 'group') {
                      setShowGroupInfoModal(true);
                    } else {
                      const other = getOtherMember(activeConv);
                      if (other) openUserProfile(other);
                    }
                  }}
                  style={{ cursor: 'pointer' }}
                  title={activeConv.type === 'group' ? 'Group info & icon' : 'View profile'}
                >
                  <Avatar
                    name={getConvTitle(activeConv)}
                    color={activeConv.type === 'dm' ? getOtherMember(activeConv)?.avatar_color : activeConv.avatar_color}
                    avatarUrl={activeConv.type === 'dm' ? getOtherMember(activeConv)?.avatar_url : activeConv.avatar_url}
                    size={38}
                    status={activeConv.type === 'dm' ? getOtherMember(activeConv)?.status : undefined}
                    showPresence={activeConv.type === 'dm'}
                  />
                </button>
                <div style={{ minWidth: 0 }}>
                  {renamingGroup && activeConv.type === 'group' ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <input
                        autoFocus
                        className="input"
                        value={groupNameDraft}
                        onChange={(e) => setGroupNameDraft(e.target.value)}
                        onKeyDown={async (e) => {
                          if (e.key === 'Enter' && groupNameDraft.trim()) {
                            await api.updateConversation(activeConv.id, { name: groupNameDraft });
                            setRenamingGroup(false);
                            onRefreshConversations();
                          } else if (e.key === 'Escape') {
                            setRenamingGroup(false);
                          }
                        }}
                        style={{ padding: '4px 8px', fontSize: 14, width: 200 }}
                      />
                      <button
                        className="btn-icon"
                        style={{ width: 26, height: 26, color: 'var(--brand-primary)' }}
                        onClick={async () => {
                          if (groupNameDraft.trim()) {
                            await api.updateConversation(activeConv.id, { name: groupNameDraft });
                            onRefreshConversations();
                          }
                          setRenamingGroup(false);
                        }}
                        title="Save group name"
                      >
                        <Check size={15} />
                      </button>
                      <button
                        className="btn-icon"
                        style={{ width: 26, height: 26 }}
                        onClick={() => setRenamingGroup(false)}
                        title="Cancel"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => {
                          const other = getOtherMember(activeConv);
                          if (activeConv.type === 'dm' && other) openUserProfile(other);
                          else if (activeConv.type === 'group') {
                            setShowPeoplePopover((s) => !s);
                          }
                        }}
                        style={{ fontSize: 15, fontWeight: 700, cursor: 'pointer' }}
                      >
                        {getConvTitle(activeConv)}
                      </button>
                      {activeConv.type === 'group' && (
                        <button
                          className="btn-icon"
                          style={{ width: 24, height: 24 }}
                          onClick={() => {
                            setGroupNameDraft(activeConv.name || getConvTitle(activeConv));
                            setRenamingGroup(true);
                          }}
                          title="Rename group"
                        >
                          <Edit3 size={13} />
                        </button>
                      )}
                      {e2eePrivateKey && activeConv.members.every((m) => Boolean(m.public_key)) && (
                        <span
                          title="Messages are end-to-end encrypted with ECDH P-256 + AES-256-GCM"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: 'var(--success-soft)',
                            color: 'var(--success)',
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        >
                          <Lock size={11} /> E2EE
                        </span>
                      )}
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {activeConv.type === 'group'
                      ? `${activeConv.members.length} members`
                      : getOtherMember(activeConv)?.custom_status || getOtherMember(activeConv)?.status || 'online'}
                  </div>
                </div>

                {/* Teams-style Chat | Files | Photos Tabs */}
                <div className="chat-header-tabs">
                  {(['chat', 'files', 'photos'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`chat-tab ${headerTab === t ? 'chat-tab--active' : ''}`}
                      onClick={() => setHeaderTab(t)}
                      style={{ textTransform: 'capitalize' }}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, position: 'relative', flexWrap: 'wrap' }}>
                {(() => {
                  const matchingCall = activeJoinableCalls.find(
                    (ac) => ac.groupConvId && ac.groupConvId === activeConv.id
                  );
                  if (!matchingCall || !onRejoinCall) return null;
                  return (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onRejoinCall(matchingCall)}
                      style={{
                        background: '#10B981',
                        color: '#FFFFFF',
                        fontWeight: 700,
                      }}
                      title="Rejoin ongoing call"
                    >
                      <Phone size={14} /> Rejoin ({matchingCall.joinedCount})
                    </button>
                  );
                })()}
                {activeConv.type === 'group' ? (
                  <>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        const targets = activeConv.members.filter((m) => m.id !== currentUser.id).map((m) => m.id);
                        onStartCall(targets, 'video', true, activeConv.id);
                      }}
                      title="Meet now"
                    >
                      <Video size={14} /> Meet now
                    </button>

                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowPeoplePopover((s) => !s);
                      }}
                      title="View and add people"
                    >
                      <Users size={14} /> {activeConv.members.length}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="btn-icon"
                      onClick={() => {
                        const targets = activeConv.members.filter((m) => m.id !== currentUser.id).map((m) => m.id);
                        onStartCall(targets, 'video', false);
                      }}
                      title="Start Video Call"
                    >
                      <Video size={17} />
                    </button>
                    <button
                      className="btn-icon"
                      onClick={() => {
                        const targets = activeConv.members.filter((m) => m.id !== currentUser.id).map((m) => m.id);
                        onStartCall(targets, 'audio', false);
                      }}
                      title="Start Audio Call"
                    >
                      <Phone size={17} />
                    </button>
                    <button
                      className="btn-icon"
                      onClick={() => {
                        setAddPeopleIds([]);
                        setShowAddPeopleModal(true);
                      }}
                      title="Add people to start a group chat"
                    >
                      <UserPlus size={17} />
                    </button>
                  </>
                )}

                {showPeoplePopover && activeConv.type === 'group' && (
                  <div
                    className="card"
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      position: 'absolute',
                      top: 42,
                      right: 0,
                      width: 265,
                      padding: 8,
                      zIndex: 60,
                      boxShadow: 'var(--shadow-lg)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <button
                      type="button"
                      className="menu-item"
                      onClick={async () => {
                        await navigator.clipboard.writeText(`${window.location.origin}/?conv=${activeConv.id}`);
                        setCopiedInvite(true);
                        setTimeout(() => setCopiedInvite(false), 1800);
                      }}
                    >
                      <LinkIcon size={14} /> {copiedInvite ? 'Link copied!' : 'Invite via link'}
                    </button>
                    <div style={{ height: 1, background: 'var(--border-subtle)', margin: '2px 0' }} />
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', padding: '2px 8px' }}>
                      People ({activeConv.members.length})
                    </div>
                    <div style={{ maxHeight: 200, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {activeConv.members.map((m) => (
                        <div
                          key={m.id}
                          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                        >
                          <button
                            type="button"
                            className="menu-item"
                            style={{ flex: 1, minWidth: 0 }}
                            onClick={() => {
                              openUserProfile(m);
                              setShowPeoplePopover(false);
                            }}
                          >
                            <Avatar name={m.name} color={m.avatar_color} avatarUrl={m.avatar_url} size={26} status={m.status} showPresence />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {m.name}
                              </div>
                              {m.id === currentUser.id && (
                                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>You</div>
                              )}
                            </div>
                          </button>
                          {activeConv.type === 'group' && m.id !== currentUser.id && (
                            <button
                              type="button"
                              className="btn-icon"
                              title={`Remove ${m.name} from group`}
                              style={{ color: 'var(--danger)', flexShrink: 0 }}
                              onClick={async (e) => {
                                e.stopPropagation();
                                await api.updateConversation(activeConv.id, { removeMemberId: m.id });
                                onRefreshConversations();
                              }}
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    <div style={{ height: 1, background: 'var(--border-subtle)', margin: '2px 0' }} />
                    <button
                      type="button"
                      className="menu-item"
                      onClick={() => {
                        setShowPeoplePopover(false);
                        setAddPeopleIds([]);
                        setShowAddPeopleModal(true);
                      }}
                    >
                      <UserPlus size={14} /> Add people
                    </button>
                  </div>
                )}

                <button
                  className={`btn-icon ${selectMode ? 'btn-secondary' : ''}`}
                  onClick={() => {
                    setSelectMode((s) => !s);
                    setSelectedMsgIds([]);
                  }}
                  title="Select multiple messages to delete"
                >
                  <CheckSquare size={17} />
                </button>
                <button
                  className={`btn-icon ${drawer === 'search' ? 'btn-secondary' : ''}`}
                  onClick={() => setDrawer((d) => (d === 'search' ? 'none' : 'search'))}
                  title="Search in conversation"
                >
                  <Search size={17} />
                </button>
                {activeConv.type === 'group' && (
                  <button
                    className="btn-icon"
                    onClick={() => {
                      const targets = activeConv.members.filter((m) => m.id !== currentUser.id).map((m) => m.id);
                      onStartCall(targets, 'audio', true, activeConv.id);
                    }}
                    title="Start Audio Call"
                  >
                    <Phone size={17} />
                  </button>
                )}
                <button
                  className={`btn-icon ${drawer === 'pinned' ? 'btn-secondary' : ''}`}
                  onClick={() => setDrawer((d) => (d === 'pinned' ? 'none' : 'pinned'))}
                  title="Pinned Messages"
                >
                  <Pin size={17} />
                </button>
                <button className="btn btn-secondary btn-sm" onClick={() => loadAiSummary('all')}>
                  <Sparkles size={14} color="var(--brand-primary)" /> Summary
                </button>
              </div>
            </div>

            {/* Group Catch-Up Banner for Newly Added Members */}
            {headerTab === 'chat' &&
              activeConv.type === 'group' &&
              !dismissedCatchUpIds.includes(activeConv.id) &&
              messages.some((m) => m.type === 'system' && m.content.includes(`added ${currentUser.name} to the group`)) && (
                <div
                  style={{
                    padding: '8px 20px',
                    background: 'var(--brand-soft)',
                    borderBottom: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <Sparkles size={15} color="var(--brand-primary)" style={{ flexShrink: 0 }} />
                    <span>
                      <strong>New to this group?</strong> Catch up on key chats, docs, links, notes, feedback &amp; tickets.
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => loadAiSummary('before_join')}>
                      View Catch-Up Summary
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => {
                        setDismissedCatchUpIds((prev) => {
                          const next = Array.from(new Set([...prev, activeConv.id]));
                          try {
                            localStorage.setItem(`connectors_dismissed_catchup_${currentUser.id}`, JSON.stringify(next));
                          } catch {}
                          return next;
                        });
                      }}
                      title="Dismiss"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              )}

            {/* Pinned Message Banner */}
            {headerTab === 'chat' && pinnedMessages.length > 0 && (
              <div
                onClick={() => {
                  const latestPin = pinnedMessages[pinnedMessages.length - 1];
                  scrollToAndHighlightMessage(latestPin.id);
                }}
                style={{
                  padding: '7px 20px',
                  background: 'var(--bg-surface)',
                  borderBottom: '1px solid var(--border-subtle)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12.5,
                  cursor: 'pointer',
                }}
                title="Jump to pinned message"
              >
                <Pin size={13} color="var(--brand-primary)" />
                <span style={{ fontWeight: 700 }}>{pinnedMessages[pinnedMessages.length - 1].sender.name}</span>
                <span style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                  {pinnedMessages[pinnedMessages.length - 1].content.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
                    /^https?:\/\//.test(part) ? (
                      <a
                        key={i}
                        href={part}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        style={{ color: 'var(--brand-primary)', textDecoration: 'underline', fontWeight: 600 }}
                      >
                        {part}
                      </a>
                    ) : (
                      <React.Fragment key={i}>{part}</React.Fragment>
                    )
                  )}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDrawer((d) => (d === 'pinned' ? 'none' : 'pinned'));
                  }}
                  style={{ fontSize: 11.5, color: 'var(--brand-primary)', fontWeight: 600 }}
                >
                  {pinnedMessages.length > 1 ? `+${pinnedMessages.length - 1} more` : 'View all'}
                </button>
              </div>
            )}

            {/* Files / Photos Tabs or Messages Area */}
            {headerTab === 'files' ? (
              <div style={{ flex: 1, padding: 24, overflowY: 'auto' }}>
                <h3 style={{ fontSize: 16, marginBottom: 14 }}>Shared Files ({sharedFilesInChat.length})</h3>
                {sharedFilesInChat.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>No files shared in this conversation yet.</div>
                ) : (
                  <div style={{ display: 'grid', gap: 10 }}>
                    {sharedFilesInChat.map((f, idx) => (
                      <div key={f.id || idx} className="card" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13.5 }}>{f.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                            Shared by {f.senderName} • {new Date(f.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        <a className="btn btn-secondary btn-sm" href={f.downloadUrl || f.url} target="_blank" rel="noreferrer">
                          <Download size={14} /> Download
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : headerTab === 'photos' ? (
              <div style={{ flex: 1, padding: 24, overflowY: 'auto' }}>
                <h3 style={{ fontSize: 16, marginBottom: 14 }}>Shared Photos & GIFs ({sharedPhotosInChat.length})</h3>
                {sharedPhotosInChat.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)', fontSize: 13.5 }}>No photos shared in this conversation yet.</div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12 }}>
                    {sharedPhotosInChat.map((p, idx) => (
                      <div key={p.id || idx} className="card" style={{ overflow: 'hidden', cursor: 'pointer' }} onClick={() => setLightboxUrl(resolveApiUrl(p.url))}>
                        <img src={p.url} alt={p.name} style={{ width: '100%', height: 150, objectFit: 'cover', display: 'block' }} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : activeConv.request_status === 'pending' ? (
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 24,
                }}
              >
                <div className="card" style={{ maxWidth: 440, width: '100%', padding: 28, textAlign: 'center' }}>
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
                    <Avatar
                      name={getConvTitle(activeConv)}
                      color={getOtherMember(activeConv)?.avatar_color || activeConv.avatar_color}
                      size={64}
                      status={getOtherMember(activeConv)?.status}
                      showPresence
                    />
                  </div>
                  <h3 style={{ fontSize: 19, marginBottom: 6 }}>{getConvTitle(activeConv)} wants to message you</h3>
                  <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 22 }}>
                    Messages from new people are hidden until you accept. Accept this request to view their messages,
                    reply, and add them to your contacts.
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={async () => {
                        await api.respondConversationRequest(activeConv.id, 'block');
                        onRefreshConversations();
                      }}
                    >
                      Block
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={async () => {
                        await api.respondConversationRequest(activeConv.id, 'decline');
                        onRefreshConversations();
                      }}
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        await api.respondConversationRequest(activeConv.id, 'accept');
                        onRefreshConversations();
                      }}
                    >
                      <Check size={14} /> Accept
                    </button>
                  </div>
                </div>
              </div>
            ) : (
            <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, position: 'relative' }}>
                <div
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                    setShowScrollBottom(distFromBottom > 180);
                  }}
                  style={{ flex: 1, overflowY: 'auto', padding: '24px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}
                >
                  {(() => {
                    const firstUnreadMsgId = lastReadCutoff
                      ? messages.find((m) => m.sender_id !== currentUser.id && m.created_at > lastReadCutoff)?.id ?? null
                      : null;
                    return messages.map((msg, msgIdx) => {
                      const isFirstUnread = firstUnreadMsgId === msg.id;
                      const lastReadDivider = isFirstUnread ? (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            margin: '8px 0',
                            color: 'var(--brand-primary)',
                            fontSize: 12,
                            fontWeight: 700,
                          }}
                        >
                          <div style={{ flex: 1, height: 1, background: 'var(--brand-primary)', opacity: 0.45 }} />
                          <span>Last read</span>
                          <div style={{ flex: 1, height: 1, background: 'var(--brand-primary)', opacity: 0.45 }} />
                        </div>
                      ) : null;
                    const prevMsg = msgIdx > 0 ? messages[msgIdx - 1] : null;
                    const msgDay = new Date(msg.created_at).toDateString();
                    const prevDay = prevMsg ? new Date(prevMsg.created_at).toDateString() : null;
                    const timeGap = prevMsg
                      ? new Date(msg.created_at).getTime() - new Date(prevMsg.created_at).getTime()
                      : 0;
                    const showDateSeparator = !prevMsg || msgDay !== prevDay || timeGap > 2 * 60 * 60 * 1000;

                      if (msg.type === 'system') {
                        return (
                          <React.Fragment key={msg.id}>
                            {lastReadDivider}
                            {showDateSeparator && (
                            <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', margin: '8px 0 4px', fontWeight: 500 }}>
                              {formatDateSeparator(msg.created_at)}
                            </div>
                          )}
                          <div
                            ref={(el) => {
                              msgRefs.current[msg.id] = el;
                            }}
                            style={{ display: 'flex', justifyContent: 'flex-start', padding: '4px 10px', margin: '2px 0' }}
                          >
                            {(() => {
                              const lower = (msg.content || '').toLowerCase();
                              const SysIcon =
                                lower.includes('removed') || lower.includes('left the group')
                                  ? UserMinus
                                  : lower.includes('added')
                                  ? UserPlus
                                  : lower.includes('group icon')
                                  ? Camera
                                  : lower.includes('renamed')
                                  ? Edit3
                                  : lower.includes('video')
                                  ? Video
                                  : Phone;
                              return (
                                <div
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 10,
                                    fontSize: 13,
                                    color: 'var(--text-secondary)',
                                  }}
                                >
                                  <SysIcon size={15} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
                                  <span>{msg.content}</span>
                                  <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
                                  </span>
                                </div>
                              );
                            })()}
                          </div>
                        </React.Fragment>
                      );
                    }

                    const mine = msg.sender_id === currentUser.id;
                    const menuOpen = openMenuMsgId === msg.id;
                    const reactionPickerOpen = openReactionPickerMsgId === msg.id;
                    const isEditingThis = editingMsgId === msg.id;
                    const imgAttachments = msg.attachments.filter((a) => a.mimeType?.startsWith('image/'));
                    const gridClass =
                      imgAttachments.length === 1
                        ? 'image-grid--1'
                        : imgAttachments.length === 2
                          ? 'image-grid--2'
                          : 'image-grid--multi';

                    return (
                      <React.Fragment key={msg.id}>
                        {lastReadDivider}
                        {showDateSeparator && (
                          <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)', margin: '8px 0 4px', fontWeight: 500 }}>
                            {formatDateSeparator(msg.created_at)}
                          </div>
                        )}
                        <div
                          ref={(el) => {
                            msgRefs.current[msg.id] = el;
                          }}
                        className="message-row"
                        onContextMenu={(e) => {
                          if (msg.is_deleted) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const x = Math.min(e.clientX, window.innerWidth - 235);
                          const y = Math.min(e.clientY, window.innerHeight - 360);
                          setContextMenu({ msg, x, y });
                        }}
                        onClick={() => {
                          if (selectMode && mine && !msg.is_deleted) {
                            setSelectedMsgIds((prev) =>
                              prev.includes(msg.id) ? prev.filter((x) => x !== msg.id) : [...prev, msg.id]
                            );
                          }
                        }}
                        style={{
                          flexDirection: mine ? 'row-reverse' : 'row',
                          cursor: selectMode && mine && !msg.is_deleted ? 'pointer' : undefined,
                          background:
                            highlightedMsgId === msg.id || selectedMsgIds.includes(msg.id)
                              ? 'var(--brand-soft)'
                              : undefined,
                          outline: highlightedMsgId === msg.id ? '2px solid var(--brand-primary)' : undefined,
                          borderRadius: highlightedMsgId === msg.id ? 12 : undefined,
                          transition: 'background 0.3s ease',
                        }}
                      >
                        {selectMode && mine && !msg.is_deleted && (
                          <input
                            type="checkbox"
                            checked={selectedMsgIds.includes(msg.id)}
                            onChange={() => {}}
                            style={{ alignSelf: 'center', width: 16, height: 16, accentColor: 'var(--brand-primary)' }}
                          />
                        )}
                        {!mine && (
                          <button
                            type="button"
                            onClick={() => openUserProfile(msg.sender)}
                            title="View profile"
                            style={{ cursor: 'pointer' }}
                          >
                            <Avatar name={msg.sender.name} color={msg.sender.avatar_color} avatarUrl={msg.sender.avatar_url} size={30} />
                          </button>
                        )}

                        <div
                          className="message-bubble-wrap"
                          style={{
                            alignItems: mine ? 'flex-end' : 'flex-start',
                            maxWidth: isEditingThis ? 'min(820px, 82%)' : undefined,
                            width: isEditingThis ? '100%' : undefined,
                          }}
                        >
                          {/* Skype / Teams-style Floating Hover Action Bar */}
                          {!msg.is_deleted && !isEditingThis && (
                            <div
                              className={`message-hover-bar ${mine ? 'message-hover-bar--mine' : 'message-hover-bar--theirs'} ${
                                menuOpen || reactionPickerOpen ? 'message-hover-bar--open' : ''
                              }`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {HOVER_EMOJIS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  className="hover-emoji-btn"
                                  onClick={() => api.reactMessage(msg.id, em)}
                                  title={`React ${em}`}
                                >
                                  {em}
                                </button>
                              ))}

                              <button
                                type="button"
                                className="hover-action-btn"
                                onClick={() => {
                                  setOpenMenuMsgId(null);
                                  setOpenReactionPickerMsgId(reactionPickerOpen ? null : msg.id);
                                }}
                                title="More reactions"
                              >
                                <SmilePlus size={15} />
                              </button>

                              <div style={{ width: 1, height: 16, background: 'var(--border-subtle)', margin: '0 2px' }} />

                              {mine && (
                                <button
                                  type="button"
                                  className="hover-action-btn"
                                  onClick={() => {
                                    setEditingMsgId(msg.id);
                                    setEditingText(msg.content);
                                    setOpenMenuMsgId(null);
                                  }}
                                  title="Edit"
                                >
                                  <Edit3 size={14} />
                                </button>
                              )}
                              <button type="button" className="hover-action-btn" onClick={() => startReply(msg)} title="Reply">
                                <Reply size={14} />
                              </button>
                              <button type="button" className="hover-action-btn" onClick={() => setForwardingMsg(msg)} title="Forward">
                                <Forward size={14} />
                              </button>
                              <button
                                type="button"
                                className="hover-action-btn"
                                onClick={() => copyMessageText(msg)}
                                title="Copy text"
                              >
                                {copiedMsgId === msg.id ? <Check size={14} color="var(--success)" /> : <Copy size={14} />}
                              </button>
                              <button
                                type="button"
                                className="hover-action-btn"
                                onClick={() => {
                                  setOpenReactionPickerMsgId(null);
                                  setOpenMenuMsgId(menuOpen ? null : msg.id);
                                }}
                                title="More options"
                              >
                                <MoreHorizontal size={15} />
                              </button>

                              {reactionPickerOpen && (
                                <EmojiPickerPopover
                                  onSelect={(em) => {
                                    api.reactMessage(msg.id, em);
                                    setOpenReactionPickerMsgId(null);
                                  }}
                                  style={{
                                    position: 'absolute',
                                    top: 34,
                                    right: mine ? 0 : 'auto',
                                    left: mine ? 'auto' : 0,
                                  }}
                                />
                              )}

                              {menuOpen && (
                                <div className="message-more-menu">
                                  <button
                                    type="button"
                                    className="menu-item"
                                    onClick={() => {
                                      startReply(msg);
                                      setOpenMenuMsgId(null);
                                    }}
                                  >
                                    <Reply size={14} /> Reply
                                  </button>
                                  <button
                                    type="button"
                                    className="menu-item"
                                    onClick={() => {
                                      setForwardingMsg(msg);
                                      setOpenMenuMsgId(null);
                                    }}
                                  >
                                    <Forward size={14} /> Forward
                                  </button>
                                  <button
                                    type="button"
                                    className="menu-item"
                                    onClick={() => {
                                      copyMessageText(msg);
                                      setOpenMenuMsgId(null);
                                    }}
                                  >
                                    <Copy size={14} /> Copy
                                  </button>
                                  <button
                                    type="button"
                                    className="menu-item"
                                    onClick={() => {
                                      api.pinMessage(msg.id);
                                      setOpenMenuMsgId(null);
                                    }}
                                  >
                                    <Pin size={14} /> {msg.is_pinned ? 'Unpin' : 'Pin message'}
                                  </button>
                                  {mine && (
                                    <>
                                      <button
                                        type="button"
                                        className="menu-item"
                                        onClick={() => {
                                          setSelectMode(true);
                                          setSelectedMsgIds([msg.id]);
                                          setOpenMenuMsgId(null);
                                        }}
                                      >
                                        <CheckSquare size={14} /> Select
                                      </button>
                                      <button
                                        type="button"
                                        className="menu-item"
                                        onClick={() => {
                                          setEditingMsgId(msg.id);
                                          setEditingText(msg.content);
                                          setOpenMenuMsgId(null);
                                        }}
                                      >
                                        <Edit3 size={14} /> Edit
                                      </button>
                                      <button
                                        type="button"
                                        className="menu-item menu-item--danger"
                                        onClick={() => {
                                          api.deleteMessage(msg.id);
                                          setOpenMenuMsgId(null);
                                        }}
                                      >
                                        <Trash2 size={14} /> Delete
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 3, display: 'flex', gap: 6 }}>
                            {!mine && (
                              <button
                                type="button"
                                onClick={() => openUserProfile(msg.sender)}
                                style={{ fontWeight: 600, color: 'var(--text-secondary)', cursor: 'pointer' }}
                              >
                                {msg.sender.name}
                              </button>
                            )}
                            <span>{new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}</span>
                            {msg.is_pinned && (
                              <span
                                style={{
                                  background: 'rgba(245, 158, 11, 0.16)',
                                  color: '#B45309',
                                  padding: '1px 7px',
                                  borderRadius: 999,
                                  fontWeight: 700,
                                  fontSize: 11,
                                }}
                              >
                                📌 Pinned
                              </span>
                            )}
                            {!msg.is_deleted && msg.forwarded_from && <span>• Forwarded from {msg.forwarded_from}</span>}
                          </div>

                          <div
                            className="card"
                            style={{
                              maxWidth: '100%',
                              minWidth: 0,
                              boxSizing: 'border-box',
                              padding: isEditingThis ? '10px 12px' : '10px 14px',
                              background: isEditingThis
                                ? 'var(--bg-surface)'
                                : mine
                                  ? 'var(--msg-mine-bg)'
                                  : msg.is_pinned
                                    ? 'rgba(245, 158, 11, 0.08)'
                                    : 'var(--bg-surface)',
                              color: isEditingThis ? 'var(--text-primary)' : mine ? 'var(--msg-mine-text)' : 'var(--text-primary)',
                              borderWidth: msg.is_pinned ? '1.5px' : '1px',
                              borderStyle: 'solid',
                              borderColor: msg.is_pinned
                                ? '#F59E0B'
                                : isEditingThis
                                  ? 'var(--border-strong)'
                                  : mine
                                    ? 'var(--msg-mine-border)'
                                    : 'var(--border-subtle)',
                              borderBottomWidth: isEditingThis ? '2px' : msg.is_pinned ? '1.5px' : '1px',
                              borderBottomColor: isEditingThis
                                ? 'var(--brand-primary)'
                                : msg.is_pinned
                                  ? '#F59E0B'
                                  : mine
                                    ? 'var(--msg-mine-border)'
                                    : 'var(--border-subtle)',
                              borderRadius: isEditingThis ? 10 : 14,
                              width: isEditingThis ? '100%' : undefined,
                            }}
                          >
                            {msg.replyTo && (
                              <div
                                style={{
                                  fontSize: 12,
                                  padding: '6px 10px',
                                  borderRadius: 6,
                                  background: mine ? 'rgba(255, 255, 255, 0.16)' : 'var(--bg-subtle)',
                                  marginBottom: 6,
                                  borderLeft: mine ? '3px solid #22D3EE' : '3px solid var(--brand-primary)',
                                  maxWidth: '100%',
                                  overflow: 'hidden',
                                }}
                              >
                                <div style={{ fontWeight: 700, marginBottom: 2 }}>{msg.replyTo.senderName}</div>
                                <div
                                  style={{
                                    opacity: 0.92,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    display: '-webkit-box',
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: 'vertical',
                                    wordBreak: 'break-word',
                                  }}
                                >
                                  {msg.replyTo.content}
                                </div>
                              </div>
                            )}

                            {msg.type === 'gif' && msg.attachments[0] && (
                              <img
                                src={resolveApiUrl(msg.attachments[0].url)}
                                alt={msg.content}
                                style={{ maxWidth: 220, borderRadius: 8, display: 'block', marginBottom: 4 }}
                              />
                            )}

                            {msg.type === 'image' && imgAttachments.length > 0 && (
                              <div>
                                <div className={`image-grid ${gridClass}`}>
                                  {imgAttachments.map((att, idx) => (
                                    <img
                                      key={att.id || idx}
                                      src={resolveApiUrl(att.url)}
                                      alt={att.name}
                                      onClick={() => setLightboxUrl(resolveApiUrl(att.url))}
                                    />
                                  ))}
                                </div>
                                {imgAttachments.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => downloadAllAttachments(imgAttachments)}
                                    className="btn btn-secondary btn-sm"
                                    style={{
                                      marginTop: 6,
                                      fontSize: 11.5,
                                      padding: '4px 10px',
                                      background: mine ? 'rgba(255,255,255,0.16)' : 'var(--bg-surface)',
                                      color: mine ? '#FFFFFF' : 'var(--text-primary)',
                                      border: mine ? '1px solid rgba(255,255,255,0.28)' : '1px solid var(--border-subtle)',
                                    }}
                                  >
                                    <Download size={13} /> Download all ({imgAttachments.length})
                                  </button>
                                )}
                              </div>
                            )}

                            {msg.type === 'video' && msg.attachments[0] && (
                              <video
                                controls
                                src={resolveApiUrl(msg.attachments[0].url)}
                                style={{ maxWidth: 280, borderRadius: 8, display: 'block', marginBottom: 6 }}
                              />
                            )}

                            {msg.type === 'voice' && msg.attachments[0] && (
                              <audio controls src={resolveApiUrl(msg.attachments[0].url)} style={{ height: 34, maxWidth: 240 }} />
                            )}

                            {msg.type === 'file' && msg.attachments.length > 0 && (
                              <div>
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns:
                                      msg.attachments.length === 1
                                        ? '1fr'
                                        : 'repeat(auto-fill, minmax(195px, 1fr))',
                                    gap: 8,
                                    minWidth: msg.attachments.length > 1 ? 'min(440px, 55vw)' : undefined,
                                  }}
                                >
                                  {msg.attachments.map((att, idx) => (
                                    <a
                                      key={att.id || idx}
                                      href={resolveApiUrl(att.downloadUrl || att.url)}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        downloadAllAttachments([att]);
                                      }}
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 10,
                                        padding: '9px 12px',
                                        borderRadius: 9,
                                        background: 'var(--bg-surface)',
                                        color: 'var(--text-primary)',
                                        border: '1px solid var(--border-subtle)',
                                        textDecoration: 'none',
                                        fontWeight: 600,
                                        fontSize: 13,
                                      }}
                                      title={`Download ${att.name}`}
                                    >
                                      <FileText size={18} color="var(--brand-primary)" style={{ flexShrink: 0 }} />
                                      <span
                                        style={{
                                          flex: 1,
                                          minWidth: 0,
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          whiteSpace: 'nowrap',
                                        }}
                                      >
                                        {att.name}
                                      </span>
                                      <Download size={15} color="var(--text-secondary)" style={{ flexShrink: 0 }} />
                                    </a>
                                  ))}
                                </div>
                                {msg.attachments.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => downloadAllAttachments(msg.attachments)}
                                    className="btn btn-secondary btn-sm"
                                    style={{
                                      marginTop: 6,
                                      fontSize: 11.5,
                                      padding: '4px 10px',
                                      background: mine ? 'rgba(255,255,255,0.16)' : 'var(--bg-surface)',
                                      color: mine ? '#FFFFFF' : 'var(--text-primary)',
                                      border: mine ? '1px solid rgba(255,255,255,0.28)' : '1px solid var(--border-subtle)',
                                    }}
                                  >
                                    <Download size={13} /> Download all ({msg.attachments.length})
                                  </button>
                                )}
                              </div>
                            )}

                            {isEditingThis ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                <textarea
                                  autoFocus
                                  rows={3}
                                  value={editingText}
                                  onChange={(e) => setEditingText(e.target.value)}
                                  onKeyDown={async (e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      await saveInlineEdit(msg.id, editingText);
                                      setEditingMsgId(null);
                                      setEditingText('');
                                    } else if (e.key === 'Escape') {
                                      setEditingMsgId(null);
                                      setEditingText('');
                                    }
                                  }}
                                  style={{
                                    width: '100%',
                                    border: 'none',
                                    outline: 'none',
                                    resize: 'none',
                                    background: 'transparent',
                                    color: 'var(--text-primary)',
                                    fontSize: 14,
                                    lineHeight: 1.5,
                                  }}
                                />
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                                  <button
                                    type="button"
                                    className="btn-icon"
                                    style={{ width: 28, height: 28 }}
                                    onClick={() => setEditingText((t) => t + '😊')}
                                    title="Insert emoji"
                                  >
                                    <Smile size={16} />
                                  </button>
                                  <div style={{ width: 1, height: 16, background: 'var(--border-subtle)', margin: '0 4px' }} />
                                  <button
                                    type="button"
                                    className="btn-icon"
                                    style={{ width: 28, height: 28 }}
                                    onClick={() => {
                                      setEditingMsgId(null);
                                      setEditingText('');
                                    }}
                                    title="Cancel (Esc)"
                                  >
                                    <X size={17} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-icon"
                                    style={{ width: 28, height: 28, color: 'var(--brand-primary)' }}
                                    onClick={async () => {
                                      await saveInlineEdit(msg.id, editingText);
                                      setEditingMsgId(null);
                                      setEditingText('');
                                    }}
                                    title="Save (Enter)"
                                  >
                                    <Check size={17} />
                                  </button>
                                </div>
                              </div>
                            ) : (
                              ((msg.type === 'text' ||
                                ((msg.type === 'image' || msg.type === 'file' || msg.type === 'video') &&
                                  msg.content)) ||
                                msg.is_deleted) && (
                                <div
                                  style={{
                                    fontSize: 13.8,
                                    lineHeight: 1.45,
                                    whiteSpace: 'pre-wrap',
                                    wordBreak: 'break-word',
                                    fontStyle: msg.is_deleted ? 'italic' : 'normal',
                                    marginTop:
                                      (msg.type === 'image' || msg.type === 'file' || msg.type === 'video') &&
                                      msg.attachments.length > 0
                                        ? 8
                                        : 0,
                                  }}
                                >
                                  {renderMessageContent(msg.content, mine)}
                                  {msg.is_edited && !msg.is_deleted && (
                                    <span style={{ fontSize: 11, opacity: 0.75, marginLeft: 6 }}>(edited)</span>
                                  )}
                                  {translatedTextByMsg[msg.id] && (
                                    <div
                                      style={{
                                        marginTop: 6,
                                        paddingTop: 6,
                                        borderTop: mine ? '1px solid rgba(255,255,255,0.25)' : '1px solid var(--border-subtle)',
                                        fontSize: 12.5,
                                        opacity: 0.92,
                                      }}
                                    >
                                      🌐 {translatedTextByMsg[msg.id]}
                                    </div>
                                  )}
                                </div>
                              )
                            )}
                          </div>

                          {/* Reaction pills & Read receipts */}
                          {(Object.keys(msg.reactions || {}).length > 0 || (mine && msg.read_by.length > 1)) && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 5, flexWrap: 'wrap' }}>
                              {Object.entries(msg.reactions || {}).map(([emoji, users]) => (
                                <button
                                  key={emoji}
                                  onClick={() => api.reactMessage(msg.id, emoji)}
                                  style={{
                                    fontSize: 12,
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    background: users.includes(currentUser.id) ? 'var(--brand-soft)' : 'var(--bg-surface)',
                                    border: '1px solid var(--border-subtle)',
                                  }}
                                >
                                  {emoji} {users.length}
                                </button>
                              ))}
                              {mine && msg.read_by.length > 1 && <CheckCheck size={13} color="var(--brand-secondary)" />}
                            </div>
                          )}
                        </div>
                      </div>
                      </React.Fragment>
                    );
                  });
                  })()}

                  {typingUsers.length > 0 && (() => {
                    const names = typingUsers.map((uid) => usersById.get(uid)?.name || 'Someone');
                    return (
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                        {names.length === 1
                          ? `${names[0]} is typing...`
                          : `${names.join(', ')} are typing...`}
                      </div>
                    );
                  })()}
                  <div ref={bottomRef} />
                </div>

                {/* Floating Jump-to-Bottom Button when scrolled up */}
                {showScrollBottom && (
                  <button
                    type="button"
                    onClick={() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    title="Jump to latest messages"
                    style={{
                      position: 'absolute',
                      right: 24,
                      bottom: 84,
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      background: 'var(--bg-surface-elevated)',
                      color: 'var(--brand-primary)',
                      border: '1px solid var(--border-strong)',
                      boxShadow: 'var(--shadow-md)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      zIndex: 28,
                    }}
                  >
                    <ArrowDown size={18} />
                  </button>
                )}

                {/* AI Smart Suggestions */}
                {aiSuggestions.length > 0 && (
                  <div style={{ padding: '6px 20px', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {aiSuggestions.map((s, i) => (
                      <button
                        key={i}
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setText(s);
                          setAiSuggestions([]);
                        }}
                      >
                        <Sparkles size={12} color="var(--brand-primary)" /> {s}
                      </button>
                    ))}
                  </div>
                )}

                {/* Multi-Select Bulk Delete Bar OR Composer */}
                {selectMode ? (
                  <div
                    style={{
                      padding: '12px 20px',
                      background: 'var(--bg-surface)',
                      borderTop: '1px solid var(--border-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontWeight: 700, fontSize: 13.5 }}>
                        {selectedMsgIds.length} selected
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          const myMsgIds = messages
                            .filter((m) => m.sender_id === currentUser.id && !m.is_deleted)
                            .map((m) => m.id);
                          setSelectedMsgIds(myMsgIds);
                        }}
                      >
                        Select All Mine
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setSelectMode(false);
                          setSelectedMsgIds([]);
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={selectedMsgIds.length === 0}
                        onClick={async () => {
                          await api.bulkDeleteMessages(selectedMsgIds);
                          setSelectMode(false);
                          setSelectedMsgIds([]);
                          onRefreshConversations();
                        }}
                      >
                        <Trash2 size={14} /> Delete ({selectedMsgIds.length})
                      </button>
                    </div>
                  </div>
                ) : (
                <form
                  onSubmit={handleSend}
                  style={{
                    padding: '12px 20px 16px',
                    background: 'var(--bg-surface)',
                    borderTop: '1px solid var(--border-subtle)',
                    position: 'relative',
                  }}
                >
                  {replyTo && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '6px 10px',
                        marginBottom: 8,
                        borderRadius: 8,
                        background: 'var(--bg-subtle)',
                        fontSize: 12.5,
                      }}
                    >
                      <span>{`Replying to ${replyTo.sender.name}: ${replyTo.content || 'Attachment'}`}</span>
                      <button type="button" onClick={() => setReplyTo(null)}>
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  {/* Staged Multi-File Chips (Teams-style) */}
                  {stagedFiles.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 8,
                        padding: '4px 0 10px',
                      }}
                    >
                      {stagedFiles.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            position: 'relative',
                            overflow: 'hidden',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '8px 10px 10px',
                            borderRadius: 8,
                            background: 'var(--bg-subtle)',
                            border: `1px solid ${item.status === 'error' ? 'var(--danger)' : 'var(--border-subtle)'}`,
                            fontSize: 13,
                            fontWeight: 600,
                            minWidth: 190,
                            maxWidth: 260,
                          }}
                          title={
                            item.status === 'uploading'
                              ? `Uploading ${item.progress}%`
                              : item.status === 'error'
                              ? item.error || 'Upload failed'
                              : 'Ready to send'
                          }
                        >
                          <FileText size={16} color={item.status === 'error' ? 'var(--danger)' : 'var(--brand-primary)'} style={{ flexShrink: 0 }} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {item.file.name}
                            </div>
                            <div style={{ fontSize: 11, fontWeight: 500, color: item.status === 'error' ? 'var(--danger)' : item.status === 'ready' ? 'var(--success)' : 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                              {item.status === 'uploading' && `Uploading ${item.progress}%`}
                              {item.status === 'ready' && (
                                <>
                                  <Check size={11} /> Ready to send
                                </>
                              )}
                              {item.status === 'error' && (item.error || 'Upload failed')}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeStagedFile(item.id)}
                            style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', flexShrink: 0 }}
                            title="Remove"
                          >
                            <X size={14} />
                          </button>
                          <div
                            style={{
                              position: 'absolute',
                              left: 0,
                              bottom: 0,
                              height: 3,
                              width: `${item.status === 'ready' ? 100 : item.progress}%`,
                              background:
                                item.status === 'error'
                                  ? 'var(--danger)'
                                  : item.status === 'ready'
                                  ? 'var(--success)'
                                  : 'var(--brand-primary)',
                              transition: 'width 0.15s ease',
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Staged Multi-Image Preview Strip */}
                  {stagedImages.length > 0 && (
                    <div className="composer-attachments-preview">
                      {stagedImages.map((img) => (
                        <div
                          key={img.id}
                          className="staged-thumb"
                          style={{ position: 'relative', overflow: 'hidden' }}
                          title={
                            img.status === 'uploading'
                              ? `Uploading ${img.progress}%`
                              : img.status === 'error'
                              ? img.error || 'Upload failed'
                              : 'Ready to send'
                          }
                        >
                          <img
                            src={img.previewUrl}
                            alt="Staged upload"
                            style={{ opacity: img.status === 'uploading' ? 0.6 : 1 }}
                          />
                          {img.status === 'uploading' && (
                            <div
                              style={{
                                position: 'absolute',
                                inset: 0,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                background: 'rgba(15, 23, 42, 0.45)',
                                color: '#FFFFFF',
                                fontSize: 11,
                                fontWeight: 700,
                              }}
                            >
                              {img.progress}%
                            </div>
                          )}
                          {img.status === 'ready' && (
                            <span
                              style={{
                                position: 'absolute',
                                left: 4,
                                bottom: 6,
                                width: 16,
                                height: 16,
                                borderRadius: '50%',
                                background: 'var(--success)',
                                color: '#FFFFFF',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Check size={10} strokeWidth={3} />
                            </span>
                          )}
                          {img.status === 'error' && (
                            <div
                              style={{
                                position: 'absolute',
                                inset: 0,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                background: 'rgba(239, 68, 68, 0.72)',
                                color: '#FFFFFF',
                                fontSize: 10.5,
                                fontWeight: 700,
                              }}
                            >
                              Error
                            </div>
                          )}
                          <div
                            style={{
                              position: 'absolute',
                              left: 0,
                              bottom: 0,
                              height: 3,
                              width: `${img.status === 'ready' ? 100 : img.progress}%`,
                              background:
                                img.status === 'error'
                                  ? 'var(--danger)'
                                  : img.status === 'ready'
                                  ? 'var(--success)'
                                  : 'var(--brand-primary)',
                              transition: 'width 0.15s ease',
                            }}
                          />
                          <button type="button" className="remove-thumb" onClick={() => removeStagedImage(img.id)}>
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        className="staged-thumb"
                        onClick={() => fileInputRef.current?.click()}
                        title="Add more images"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <Plus size={20} />
                      </button>
                    </div>
                  )}

                  {(showEmojis || showGifs) && (
                    <EmojiPickerPopover
                      initialTab={showGifs ? 'gifs' : 'all'}
                      gifs={GIFS}
                      onSelect={(em) => {
                        setText((t) => t + em);
                        setShowEmojis(false);
                        setShowGifs(false);
                      }}
                      onSelectGif={(url, title) => sendGif(url, title)}
                      style={{ position: 'absolute', bottom: 72, left: 20 }}
                    />
                  )}

                  {showAiMenu && (
                    <div
                      className="card"
                      style={{
                        position: 'absolute',
                        bottom: 72,
                        right: 70,
                        padding: 10,
                        width: 240,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        zIndex: 30,
                      }}
                    >
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          loadAiSuggestions();
                          setShowAiMenu(false);
                        }}
                      >
                        <Sparkles size={13} /> Short Smart Replies
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={!text.trim()}
                        onClick={async () => {
                          const r = await api.aiRewrite(text, 'concise');
                          setText(r.rewritten);
                          setShowAiMenu(false);
                        }}
                      >
                        <Wand2 size={13} /> Make Shorter
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={!text.trim()}
                        onClick={async () => {
                          const r = await api.aiRewrite(text, 'grammar');
                          setText(r.rewritten);
                          setShowAiMenu(false);
                        }}
                      >
                        <Check size={13} /> Fix Grammar & Spelling
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={!text.trim()}
                        onClick={async () => {
                          const r = await api.aiRewrite(text, 'professional');
                          setText(r.rewritten);
                          setShowAiMenu(false);
                        }}
                      >
                        <Wand2 size={13} /> Rewrite Professionally
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={!text.trim()}
                        onClick={async () => {
                          const r = await api.aiRewrite(text, 'friendly');
                          setText(r.rewritten);
                          setShowAiMenu(false);
                        }}
                      >
                        <Smile size={13} /> Make Friendly
                      </button>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {(['spanish', 'hindi', 'french'] as const).map((lang) => (
                          <button
                            key={lang}
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ flex: 1, fontSize: 11, padding: '4px 6px', textTransform: 'capitalize' }}
                            disabled={!text.trim()}
                            onClick={async () => {
                              const r = await api.aiTranslate(text, lang);
                              setText(r.translated);
                              setShowAiMenu(false);
                            }}
                          >
                            <Languages size={11} /> {lang.slice(0, 2).toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Teams-Style Floating Spelling Popover */}
                  {activeSpell && mentionQuery === null && (
                    <div
                      className="card"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: 'absolute',
                        bottom: 70,
                        left: 170,
                        width: 220,
                        padding: '8px 6px 6px',
                        zIndex: 42,
                        boxShadow: 'var(--shadow-lg)',
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', padding: '2px 10px 6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>Spelling</span>
                        <button type="button" onClick={() => setSpellPopoverDismissed(true)} style={{ color: 'var(--text-muted)' }}>
                          <X size={13} />
                        </button>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {activeSpell.suggestions.map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            className="menu-item"
                            style={{ fontWeight: 600, fontSize: 14, padding: '7px 10px' }}
                            onClick={() => applySpellingSuggestion(sug, activeSpell.start, activeSpell.end)}
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          marginTop: 6,
                          paddingTop: 6,
                          borderTop: '1px solid var(--border-subtle)',
                          paddingLeft: 4,
                        }}
                      >
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ width: 28, height: 28 }}
                          onClick={() => setIgnoredWords((prev) => [...prev, activeSpell.wrong.toLowerCase()])}
                          title={`Ignore "${activeSpell.wrong}"`}
                        >
                          <Ban size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ width: 28, height: 28 }}
                          onClick={() => {
                            addToCustomDictionary(activeSpell.wrong);
                            setIgnoredWords((prev) => [...prev, activeSpell.wrong.toLowerCase()]);
                          }}
                          title={`Add "${activeSpell.wrong}" to dictionary`}
                        >
                          <BookPlus size={14} />
                        </button>
                      </div>
                    </div>
                  )}

                  {/* @Mentions Suggestions Popover */}
                  {mentionQuery !== null && mentionCandidates.length > 0 && (
                    <div
                      className="card"
                      style={{
                        position: 'absolute',
                        bottom: 70,
                        left: 160,
                        width: 270,
                        padding: 6,
                        zIndex: 40,
                        boxShadow: 'var(--shadow-lg)',
                      }}
                    >
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', padding: '4px 8px 6px' }}>
                        Suggestions
                      </div>
                      {mentionCandidates.map((u, idx) => (
                        <button
                          key={u.id}
                          type="button"
                          className={`list-item ${idx === mentionIndex ? 'list-item--active' : ''}`}
                          style={{ padding: '7px 10px' }}
                          onClick={() => insertMention(u.name)}
                        >
                          <Avatar name={u.name} color={u.avatar_color} avatarUrl={'avatar_url' in u ? u.avatar_url : undefined} size={28} status={u.status} showPresence={u.id !== 'everyone'} />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{u.name}</div>
                            {u.title && <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{u.title}</div>}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Rich Text Formatting Toolbar (Teams-style) */}
                  {showFormatBar && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        paddingBottom: 8,
                        marginBottom: 8,
                        borderBottom: '1px solid var(--border-subtle)',
                        flexWrap: 'wrap',
                      }}
                    >
                      {[
                        { icon: Bold, title: 'Bold (Ctrl+B)', wrap: ['**', '**', 'bold'] as const },
                        { icon: Italic, title: 'Italic (Ctrl+I)', wrap: ['*', '*', 'italic'] as const },
                        { icon: Underline, title: 'Underline (Ctrl+U)', wrap: ['__', '__', 'underlined'] as const },
                        { icon: Strikethrough, title: 'Strikethrough', wrap: ['~~', '~~', 'text'] as const },
                        { icon: Code2, title: 'Inline Code (Ctrl+E)', wrap: ['`', '`', 'code'] as const },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.title}
                            type="button"
                            className="btn-icon"
                            style={{ width: 28, height: 28 }}
                            title={item.title}
                            onClick={() => {
                              const el = composerRef.current;
                              const s = el?.selectionStart ?? text.length;
                              const end = el?.selectionEnd ?? text.length;
                              const res = applyTextWrap(text, s, end, item.wrap[0], item.wrap[1], item.wrap[2]);
                              setText(res.nextText);
                              requestAnimationFrame(() => {
                                el?.focus();
                                el?.setSelectionRange(res.nextCursorStart, res.nextCursorEnd);
                              });
                            }}
                          >
                            <Icon size={15} />
                          </button>
                        );
                      })}
                      <div style={{ width: 1, height: 16, background: 'var(--border-subtle)', margin: '0 4px' }} />

                      {/* Text Highlight */}
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: 28, height: 28 }}
                        title="Text highlight"
                        onClick={() => {
                          const el = composerRef.current;
                          const s = el?.selectionStart ?? text.length;
                          const end = el?.selectionEnd ?? text.length;
                          const res = applyTextWrap(text, s, end, '==', '==', 'highlighted');
                          updateComposerText(res.nextText);
                          requestAnimationFrame(() => {
                            el?.focus();
                            el?.setSelectionRange(res.nextCursorStart, res.nextCursorEnd);
                          });
                        }}
                      >
                        <Highlighter size={15} />
                      </button>

                      {/* Font Color */}
                      <div style={{ position: 'relative' }}>
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ width: 28, height: 28 }}
                          title="Font color"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowColorMenu((c) => !c);
                            setShowSizeMenu(false);
                          }}
                        >
                          <Palette size={15} />
                        </button>
                        {showColorMenu && (
                          <div
                            className="card"
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              position: 'absolute',
                              bottom: 34,
                              left: 0,
                              padding: 6,
                              display: 'flex',
                              gap: 6,
                              zIndex: 55,
                              boxShadow: 'var(--shadow-lg)',
                            }}
                          >
                            {['#EF4444', '#2563EB', '#10B981', '#F59E0B', '#8B5CF6', '#64748B'].map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => {
                                  const el = composerRef.current;
                                  const s = el?.selectionStart ?? text.length;
                                  const end = el?.selectionEnd ?? text.length;
                                  const res = applyTextWrap(text, s, end, `[color:${hex}]`, '[/color]', 'colored');
                                  updateComposerText(res.nextText);
                                  setShowColorMenu(false);
                                  requestAnimationFrame(() => el?.focus());
                                }}
                                style={{
                                  width: 20,
                                  height: 20,
                                  borderRadius: '50%',
                                  background: hex,
                                  border: '2px solid #fff',
                                  boxShadow: '0 0 0 1px var(--border-strong)',
                                }}
                                title={hex}
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Font Size */}
                      <div style={{ position: 'relative' }}>
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ width: 28, height: 28 }}
                          title="Font size"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowSizeMenu((s) => !s);
                            setShowColorMenu(false);
                          }}
                        >
                          <ALargeSmall size={16} />
                        </button>
                        {showSizeMenu && (
                          <div
                            className="card"
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              position: 'absolute',
                              bottom: 34,
                              left: 0,
                              padding: 4,
                              width: 110,
                              zIndex: 55,
                              boxShadow: 'var(--shadow-lg)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 2,
                            }}
                          >
                            {(
                              [
                                ['sm', 'Small'],
                                ['lg', 'Large'],
                              ] as const
                            ).map(([sz, label]) => (
                              <button
                                key={sz}
                                type="button"
                                className="menu-item"
                                onClick={() => {
                                  const el = composerRef.current;
                                  const s = el?.selectionStart ?? text.length;
                                  const end = el?.selectionEnd ?? text.length;
                                  const res = applyTextWrap(text, s, end, `[size:${sz}]`, '[/size]', label.toLowerCase());
                                  updateComposerText(res.nextText);
                                  setShowSizeMenu(false);
                                  requestAnimationFrame(() => el?.focus());
                                }}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div style={{ width: 1, height: 16, background: 'var(--border-subtle)', margin: '0 4px' }} />

                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: 28, height: 28 }}
                        title="Insert link"
                        onClick={() => {
                          const el = composerRef.current;
                          const s = el?.selectionStart ?? text.length;
                          const end = el?.selectionEnd ?? text.length;
                          const res = applyTextWrap(text, s, end, '[', '](https://example.com)', 'link text');
                          updateComposerText(res.nextText);
                          requestAnimationFrame(() => el?.focus());
                        }}
                      >
                        <Link2 size={15} />
                      </button>

                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: 28, height: 28 }}
                        title="Bulleted list"
                        onClick={() => {
                          setText((t) => (t ? `${t}\n• ` : '• '));
                          composerRef.current?.focus();
                        }}
                      >
                        <List size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: 28, height: 28 }}
                        title="Numbered list"
                        onClick={() => {
                          setText((t) => (t ? `${t}\n1. ` : '1. '));
                          composerRef.current?.focus();
                        }}
                      >
                        <ListOrdered size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: 28, height: 28 }}
                        title="Quote"
                        onClick={() => {
                          setText((t) => (t ? `${t}\n> ` : '> '));
                          composerRef.current?.focus();
                        }}
                      >
                        <Quote size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '3px 8px', fontSize: 11.5, marginLeft: 4 }}
                        title="Insert Code Block (Ctrl+Shift+C)"
                        onClick={() => {
                          updateComposerText(text ? `${text}\n\`\`\`code\n\n\`\`\`` : '```code\n\n```');
                          composerRef.current?.focus();
                        }}
                      >
                        Code Block
                      </button>

                      <div style={{ position: 'relative', marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ width: 28, height: 28 }}
                          title="Discard draft"
                          onClick={() => {
                            setText('');
                            setStagedImages([]);
                            setStagedFiles([]);
                            setReplyTo(null);
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ width: 28, height: 28 }}
                          title="More formatting options"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowMoreFormatMenu((m) => !m);
                          }}
                        >
                          <MoreHorizontal size={16} />
                        </button>

                        {showMoreFormatMenu && (
                          <div
                            className="card"
                            onClick={(e) => e.stopPropagation()}
                            style={{
                              position: 'absolute',
                              bottom: 34,
                              right: 0,
                              width: 220,
                              padding: 6,
                              zIndex: 55,
                              boxShadow: 'var(--shadow-lg)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 2,
                            }}
                          >
                            <button
                              type="button"
                              className="menu-item"
                              onClick={() => {
                                updateComposerText(text ? `${text}\n### ` : '### ');
                                setShowMoreFormatMenu(false);
                                composerRef.current?.focus();
                              }}
                            >
                              <Pilcrow size={14} /> Paragraph / Heading
                            </button>
                            <button
                              type="button"
                              className="menu-item"
                              onClick={() => {
                                updateComposerText(text ? `${text}\n\`\`\`code\n\n\`\`\`` : '```code\n\n```');
                                setShowMoreFormatMenu(false);
                                composerRef.current?.focus();
                              }}
                            >
                              <Code2 size={14} /> Code (Ctrl+Shift+C)
                            </button>
                            <button
                              type="button"
                              className="menu-item"
                              onClick={() => {
                                const cleaned = text.replace(/(\*\*|\*|__|~~|`|###\s?|^>\s?)/gm, '');
                                updateComposerText(cleaned);
                                setShowMoreFormatMenu(false);
                              }}
                            >
                              <RemoveFormatting size={14} /> Clear all formatting
                            </button>
                            <div style={{ height: 1, background: 'var(--border-subtle)', margin: '3px 0' }} />
                            <button
                              type="button"
                              className="menu-item"
                              onClick={() => {
                                updateComposerText(text.replace(/^  /gm, ''));
                                setShowMoreFormatMenu(false);
                              }}
                            >
                              <IndentDecrease size={14} /> Decrease indent
                            </button>
                            <button
                              type="button"
                              className="menu-item"
                              onClick={() => {
                                updateComposerText(text.replace(/^/gm, '  '));
                                setShowMoreFormatMenu(false);
                              }}
                            >
                              <IndentIncrease size={14} /> Increase indent
                            </button>
                            <div style={{ height: 1, background: 'var(--border-subtle)', margin: '3px 0' }} />
                            <button
                              type="button"
                              className="menu-item"
                              onClick={() => {
                                updateComposerText(text ? `${text}\n---\n` : '---\n');
                                setShowMoreFormatMenu(false);
                              }}
                            >
                              <Minus size={14} /> Insert horizontal rule
                            </button>
                            <button
                              type="button"
                              className="menu-item"
                              onClick={() => {
                                const tbl = '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Item 1 | Item 2 | Item 3 |';
                                updateComposerText(text ? `${text}\n${tbl}` : tbl);
                                setShowMoreFormatMenu(false);
                              }}
                            >
                              <Table2 size={14} /> Insert table
                            </button>
                            <div style={{ height: 1, background: 'var(--border-subtle)', margin: '3px 0' }} />
                            <button
                              type="button"
                              className="menu-item"
                              disabled={undoStack.length === 0}
                              onClick={() => {
                                if (undoStack.length === 0) return;
                                const prev = undoStack[undoStack.length - 1];
                                setRedoStack((r) => [...r, text]);
                                setUndoStack((u) => u.slice(0, -1));
                                setText(prev);
                                setShowMoreFormatMenu(false);
                              }}
                            >
                              <Undo2 size={14} /> Undo typing
                            </button>
                            <button
                              type="button"
                              className="menu-item"
                              disabled={redoStack.length === 0}
                              onClick={() => {
                                if (redoStack.length === 0) return;
                                const next = redoStack[redoStack.length - 1];
                                setUndoStack((u) => [...u, text]);
                                setRedoStack((r) => r.slice(0, -1));
                                setText(next);
                                setShowMoreFormatMenu(false);
                              }}
                            >
                              <Redo2 size={14} /> Redo typing
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="chat-composer-row">
                    <input type="file" multiple ref={fileInputRef} hidden onChange={handleFileUpload} />
                    <button
                      type="button"
                      className={`btn-icon ${showFormatBar ? 'btn-secondary' : ''}`}
                      onClick={() => setShowFormatBar((s) => !s)}
                      title="Format text (Bold, Italic, Underline, Lists, Code)"
                    >
                      <Type size={17} />
                    </button>
                    <button type="button" className="btn-icon" onClick={() => fileInputRef.current?.click()} title="Attach files or multiple images">
                      <Paperclip size={18} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowEmojis((s) => !s);
                        setShowGifs(false);
                        setShowAiMenu(false);
                      }}
                      title="Emoji"
                    >
                      <Smile size={18} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowGifs((s) => !s);
                        setShowEmojis(false);
                        setShowAiMenu(false);
                      }}
                      title="GIF"
                    >
                      <ImageIcon size={18} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={toggleVoiceRecording}
                      style={recording ? { color: 'var(--danger)', background: 'var(--danger-soft)' } : undefined}
                      title={recording ? 'Stop recording' : 'Record voice message'}
                    >
                      {recording ? <Square size={16} /> : <Mic size={18} />}
                    </button>

                    <div className="mention-input-wrap">
                      {hasRichBackdrop && (
                        <div className="mention-input-backdrop" aria-hidden="true">
                          {renderComposerBackdrop(text)}
                        </div>
                      )}
                      <textarea
                        ref={composerRef}
                        rows={Math.min(5, Math.max(1, text.split('\n').length))}
                        className={`mention-input-field ${hasRichBackdrop ? 'mention-input-field--overlay' : ''}`}
                        spellCheck
                        autoCorrect="on"
                        autoCapitalize="sentences"
                        placeholder={`Message ${getConvTitle(activeConv)} (Enter to send, Shift+Enter for new line)...`}
                        value={text}
                        onChange={(e) => handleTyping(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
                            e.preventDefault();
                            updateComposerText(text ? `${text}\n\`\`\`code\n\n\`\`\`` : '```code\n\n```');
                            return;
                          }
                          if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                            const k = e.key.toLowerCase();
                            const el = composerRef.current;
                            const s = el?.selectionStart ?? text.length;
                            const end = el?.selectionEnd ?? text.length;
                            if (k === 'b' || k === 'i' || k === 'u' || k === 'e') {
                              e.preventDefault();
                              const map = {
                                b: ['**', '**', 'bold'],
                                i: ['*', '*', 'italic'],
                                u: ['__', '__', 'underlined'],
                                e: ['`', '`', 'code'],
                              } as const;
                              const [pre, suf, ph] = map[k];
                              const res = applyTextWrap(text, s, end, pre, suf, ph);
                              setText(res.nextText);
                              requestAnimationFrame(() => el?.setSelectionRange(res.nextCursorStart, res.nextCursorEnd));
                              return;
                            }
                          }
                          if (mentionQuery !== null && mentionCandidates.length > 0) {
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setMentionIndex((i) => (i + 1) % mentionCandidates.length);
                              return;
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setMentionIndex((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length);
                              return;
                            } else if (e.key === 'Enter' || e.key === 'Tab') {
                              e.preventDefault();
                              insertMention(mentionCandidates[mentionIndex].name);
                              return;
                            } else if (e.key === 'Escape') {
                              setMentionQuery(null);
                              return;
                            }
                          }
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSend();
                          }
                        }}
                        onPaste={handlePaste}
                        style={{
                          color: hasRichBackdrop ? 'transparent' : 'var(--text-primary)',
                        }}
                      />
                    </div>

                    <button
                      type="button"
                      className={`btn btn-sm ${autoCorrectOn ? 'btn-secondary' : 'btn-ghost'}`}
                      onClick={() => setAutoCorrectOn((v) => !v)}
                      title={autoCorrectOn ? 'Auto-correct ON (click to disable)' : 'Auto-correct OFF (click to enable)'}
                      style={{
                        padding: '5px 8px',
                        fontSize: 11.5,
                        color: autoCorrectOn ? 'var(--brand-primary)' : 'var(--text-muted)',
                      }}
                    >
                      Aa
                    </button>

                    <button
                      type="button"
                      className="btn-icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowAiMenu((s) => !s);
                        setShowEmojis(false);
                        setShowGifs(false);
                      }}
                      title="AI Writing Tools"
                    >
                      <Sparkles size={18} color="var(--brand-primary)" />
                    </button>

                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={
                        sendingFiles ||
                        stagedFiles.some((f) => f.status === 'uploading') ||
                        stagedImages.some((img) => img.status === 'uploading') ||
                        (!text.trim() && stagedImages.length === 0 && stagedFiles.length === 0)
                      }
                      title={
                        stagedFiles.some((f) => f.status === 'uploading') ||
                        stagedImages.some((img) => img.status === 'uploading')
                          ? 'Uploading...'
                          : 'Send'
                      }
                    >
                      <Send size={16} />
                    </button>
                  </div>
                </form>
                )}
              </div>

              {/* Right Drawer: In-Chat Search / Pinned */}
              {(drawer === 'search' || drawer === 'pinned') && (
                <div
                  style={{
                    width: 310,
                    background: 'var(--bg-surface)',
                    borderLeft: '1px solid var(--border-subtle)',
                    padding: 16,
                    display: 'flex',
                    flexDirection: 'column',
                    overflowY: 'auto',
                    overflowX: 'hidden',
                    wordBreak: 'break-word',
                    overflowWrap: 'anywhere',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                    <h4 style={{ fontSize: 15, fontWeight: 700 }}>
                      {drawer === 'search' ? 'Find in chat' : 'Pinned Messages'}
                    </h4>
                    <button className="btn-icon" onClick={() => setDrawer('none')}>
                      <X size={16} />
                    </button>
                  </div>

                  {drawer === 'search' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          border: '1px solid var(--border-subtle)',
                          borderBottom: '2px solid var(--brand-primary)',
                          borderRadius: 8,
                          padding: '6px 10px',
                          background: 'var(--bg-app)',
                          gap: 8,
                        }}
                      >
                        <input
                          autoFocus
                          placeholder="Search in conversation..."
                          value={inChatSearch}
                          onChange={(e) => setInChatSearch(e.target.value)}
                          style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', fontSize: 13.5 }}
                        />
                        {(inChatSearch || searchHasAttachment) && (
                          <button
                            type="button"
                            onClick={() => {
                              setInChatSearch('');
                              setSearchHasAttachment(false);
                            }}
                            style={{ color: 'var(--brand-primary)', fontSize: 12.5, fontWeight: 600 }}
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => setSearchHasAttachment((v) => !v)}
                          style={{
                            padding: '5px 12px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 600,
                            background: searchHasAttachment ? 'var(--brand-primary)' : 'var(--brand-soft)',
                            color: searchHasAttachment ? '#FFFFFF' : 'var(--brand-primary)',
                          }}
                        >
                          Has attachment
                        </button>
                      </div>

                      {(inChatSearch.trim() || searchHasAttachment) && (
                        <>
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', paddingTop: 4 }}>
                            This month ({searchResults.length})
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            {searchResults.map((m) => (
                              <button
                                key={m.id}
                                onClick={() => scrollToAndHighlightMessage(m.id)}
                                style={{
                                  display: 'flex',
                                  alignItems: 'flex-start',
                                  gap: 10,
                                  padding: '10px 4px',
                                  textAlign: 'left',
                                  borderBottom: '1px solid var(--border-subtle)',
                                }}
                              >
                                <Avatar
                                  name={m.sender.name}
                                  color={m.sender.avatar_color}
                                  size={30}
                                  status={m.sender.status}
                                  showPresence
                                />
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                                    <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                                      {m.sender_id === currentUser.id ? 'You' : m.sender.name}
                                    </span>
                                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                      {new Date(m.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true })}
                                    </span>
                                  </div>
                                  <div style={{ fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.4 }}>
                                    {highlightSearch(m.content || 'Attachment', inChatSearch)}
                                  </div>
                                </div>
                              </button>
                            ))}
                            {searchResults.length === 0 && (
                              <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '16px 0' }}>
                                No matching messages found.
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {drawer === 'pinned' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {pinnedMessages.length === 0 ? (
                        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No pinned messages yet.</div>
                      ) : (
                        pinnedMessages.map((pm) => (
                          <div
                            key={pm.id}
                            className="card"
                            onClick={() => scrollToAndHighlightMessage(pm.id)}
                            style={{
                              padding: 12,
                              fontSize: 13,
                              cursor: 'pointer',
                              wordBreak: 'break-word',
                              overflowWrap: 'anywhere',
                            }}
                            title="Click to jump to this message in chat"
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                              <span style={{ fontWeight: 700 }}>{pm.sender.name}</span>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                style={{ padding: '2px 6px', fontSize: 11.5 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  api.pinMessage(pm.id);
                                }}
                              >
                                Unpin
                              </button>
                            </div>
                            <div
                              style={{ lineHeight: 1.45, color: 'var(--text-primary)' }}
                              onClick={(e) => {
                                if ((e.target as HTMLElement).tagName === 'A') e.stopPropagation();
                              }}
                            >
                              {renderMessageContent(pm.content, false)}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            )}
          </>
        )}
      </div>

      {/* AI Conversation Summary Modal (keeps main chat area spacious) */}
      {drawer === 'ai' && (
        <div className="modal-backdrop" onClick={() => setDrawer('none')}>
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 740, maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={18} color="var(--brand-primary)" />
                <h3>Group &amp; Chat Catch-Up Summary</h3>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {addedMeMsg && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => loadAiSummary(aiScope === 'before_join' ? 'all' : 'before_join')}
                    title="Switch between history before you joined and all messages"
                  >
                    {aiScope === 'before_join'
                      ? removedMeMsg
                        ? 'Showing: While you were away'
                        : 'Showing: Before I joined'
                      : 'Showing: All messages'}
                  </button>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadAiSummary(aiScope)}>
                  Refresh
                </button>
                <button className="btn-icon" onClick={() => setDrawer('none')}>
                  <X size={18} />
                </button>
              </div>
            </div>
            {aiSummary && (
              <div
                style={{
                  display: 'flex',
                  gap: 6,
                  flexWrap: 'wrap',
                  padding: '10px 20px',
                  borderBottom: '1px solid var(--border-subtle)',
                  background: 'var(--bg-surface)',
                  flexShrink: 0,
                }}
              >
                {(
                  [
                    ['all', 'All'],
                    ['tickets', `Tickets & Feedback (${aiSummary.ticketsAndFeedback?.length || 0})`],
                    ['links', `Links (${aiSummary.links?.length || 0})`],
                    ['docs', `Docs (${aiSummary.docs?.length || 0})`],
                    ['notes', `Notes (${aiSummary.notes?.length || 0})`],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    className={`btn btn-sm ${aiTab === k ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setAiTab(k)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="modal-body" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, fontSize: 13.5 }}>
              {!aiSummary ? (
                <div style={{ color: 'var(--text-muted)', padding: '24px 0', textAlign: 'center' }}>
                  Analyzing conversation, docs, links &amp; tickets...
                </div>
              ) : (
                <>

                  {aiTab === 'all' && (
                    <>
                      <div className="card" style={{ padding: 14, whiteSpace: 'pre-line', lineHeight: 1.55, overflowWrap: 'anywhere' }}>
                        {renderSummaryTextWithLinks(aiSummary.summary)}
                      </div>

                      <div>
                        <div style={{ fontWeight: 700, marginBottom: 8 }}>Action Items</div>
                        {aiSummary.actionItems.length === 0 ? (
                          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No explicit action items detected.</div>
                        ) : (
                          <ul style={{ paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, margin: 0 }}>
                            {aiSummary.actionItems.map((a, i) => (
                              <li key={i} style={{ lineHeight: 1.45, overflowWrap: 'anywhere' }}>{a}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </>
                  )}

                  {(aiTab === 'all' || aiTab === 'tickets') && (
                    <div>
                      <div style={{ fontWeight: 700, marginBottom: 8 }}>
                        DD Tickets &amp; Feedback ({aiSummary.ticketsAndFeedback?.length || 0})
                      </div>
                      {!aiSummary.ticketsAndFeedback || aiSummary.ticketsAndFeedback.length === 0 ? (
                        <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No tickets or feedback mentioned yet.</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {aiSummary.ticketsAndFeedback.map((t, i) => (
                            <div
                              key={i}
                              className="card"
                              onClick={() => jumpToSummaryMessage(t.messageId)}
                              style={{ padding: 12, cursor: t.messageId ? 'pointer' : 'default' }}
                              title={t.messageId ? 'Click to jump to this message in chat' : undefined}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 }}>
                                <span style={{ fontWeight: 700, fontSize: 12.5 }}>
                                  {t.sender}
                                  {t.createdAt && (
                                    <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: 8, fontSize: 11.5 }}>
                                      {formatSummaryTime(t.createdAt)}
                                    </span>
                                  )}
                                </span>
                                <span className="badge" style={{ fontSize: 11 }}>{t.tag}</span>
                              </div>
                              <div style={{ fontSize: 13, color: 'var(--text-secondary)', overflowWrap: 'anywhere', lineHeight: 1.45 }}>
                                {renderSummaryTextWithLinks(t.text)}
                              </div>
                              {t.urls && t.urls.length > 0 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
                                  {t.urls.map((u, ui) => (
                                    <a
                                      key={ui}
                                      href={u}
                                      target="_blank"
                                      rel="noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      style={{ fontSize: 12.5, color: 'var(--brand-primary)', textDecoration: 'underline', overflowWrap: 'anywhere' }}
                                    >
                                      {u}
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {(aiTab === 'all' || aiTab === 'links') && (
                    <div>
                      <div style={{ fontWeight: 700, marginBottom: 8 }}>
                        Shared Links ({aiSummary.links?.length || 0})
                      </div>
                      {!aiSummary.links || aiSummary.links.length === 0 ? (
                        <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No links shared yet.</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {aiSummary.links.map((l, i) => (
                            <div
                              key={i}
                              className="card"
                              onClick={() => jumpToSummaryMessage(l.messageId)}
                              style={{ padding: 11, cursor: l.messageId ? 'pointer' : 'default' }}
                              title={l.messageId ? 'Click card to jump to message, or click URL to open' : undefined}
                            >
                              <a
                                href={l.url}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.4, color: 'var(--brand-primary)', textDecoration: 'underline', overflowWrap: 'anywhere', display: 'block' }}
                              >
                                {l.url}
                              </a>
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                                Shared by {l.sender}
                                {l.createdAt ? ` • ${formatSummaryTime(l.createdAt)}` : ''}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {(aiTab === 'all' || aiTab === 'docs') && (
                    <div>
                      <div style={{ fontWeight: 700, marginBottom: 8 }}>
                        Shared Docs &amp; Files ({aiSummary.docs?.length || 0})
                      </div>
                      {!aiSummary.docs || aiSummary.docs.length === 0 ? (
                        <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No documents shared yet.</div>
                      ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 8 }}>
                          {aiSummary.docs.map((d, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() =>
                                downloadAllAttachments([
                                  { id: `doc-${i}`, name: d.name, mimeType: '', size: 0, url: d.url, downloadUrl: d.downloadUrl },
                                ])
                              }
                              className="card"
                              style={{ padding: 11, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, textAlign: 'left', color: 'var(--text-primary)', cursor: 'pointer' }}
                              title={`Download ${d.name}`}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</div>
                                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                  {d.senderName ? `By ${d.senderName}` : ''}
                                  {d.createdAt ? `${d.senderName ? ' • ' : ''}${formatSummaryTime(d.createdAt)}` : ''}
                                </div>
                              </div>
                              <Download size={15} color="var(--brand-primary)" style={{ flexShrink: 0 }} />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {(aiTab === 'all' || aiTab === 'notes') && (
                    <div>
                      <div style={{ fontWeight: 700, marginBottom: 8 }}>
                        Notes &amp; Pinned ({aiSummary.notes?.length || 0})
                      </div>
                      {!aiSummary.notes || aiSummary.notes.length === 0 ? (
                        <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No notes or pinned highlights yet.</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {aiSummary.notes.map((n, i) => (
                            <div
                              key={i}
                              className="card"
                              onClick={() => jumpToSummaryMessage(n.messageId)}
                              style={{ padding: 11, cursor: n.messageId ? 'pointer' : 'default' }}
                              title={n.messageId ? 'Click to jump to this message in chat' : undefined}
                            >
                              <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 3 }}>
                                {n.sender}
                                {n.createdAt && (
                                  <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: 8, fontSize: 11.5 }}>
                                    {formatSummaryTime(n.createdAt)}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: 13, color: 'var(--text-secondary)', overflowWrap: 'anywhere', lineHeight: 1.45 }}>
                                {renderSummaryTextWithLinks(n.text)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Forward Modal */}
      {forwardingMsg && (
        <div className="modal-backdrop" onClick={() => setForwardingMsg(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Forward Message</h3>
              <button className="btn-icon" onClick={() => setForwardingMsg(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="card" style={{ padding: 10, fontSize: 13, background: 'var(--bg-subtle)' }}>
                "{forwardingMsg.content || 'Attachment'}"
              </div>
              {conversations.map((c) => (
                <button
                  key={c.id}
                  className="list-item"
                  onClick={async () => {
                    await api.forwardMessage(forwardingMsg.id, c.id);
                    setForwardingMsg(null);
                    onRefreshConversations();
                  }}
                >
                  <Avatar name={getConvTitle(c)} color={c.avatar_color} size={32} />
                  <span style={{ fontWeight: 600, fontSize: 13.5 }}>{getConvTitle(c)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Teams-Style Full-Screen Media Gallery Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 120,
            background: 'rgba(15, 17, 23, 0.94)',
            display: 'flex',
            flexDirection: 'column',
            color: '#FFFFFF',
          }}
        >
          {/* Top Bar */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 20px',
              borderBottom: '1px solid rgba(255,255,255,0.08)',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                style={{
                  color: '#E2E8F0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.08)',
                }}
                title="Close (Esc)"
              >
                <ArrowLeft size={18} />
              </button>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {currentLightboxPhoto?.senderName || 'Image Preview'}
                </div>
                <div style={{ fontSize: 12, color: '#94A3B8', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span>{currentLightboxPhoto?.name || 'image'}</span>
                  {currentLightboxPhoto?.createdAt && (
                    <>
                      <span>•</span>
                      <span>
                        {new Date(currentLightboxPhoto.createdAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </span>
                    </>
                  )}
                  {currentLightboxPhoto?.messageId && (
                    <>
                      <span>•</span>
                      <button
                        type="button"
                        onClick={() => {
                          const mid = currentLightboxPhoto.messageId;
                          setLightboxUrl(null);
                          setHeaderTab('chat');
                          requestAnimationFrame(() => {
                            msgRefs.current[mid]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          });
                        }}
                        style={{ color: '#93C5FD', fontSize: 12, fontWeight: 600 }}
                      >
                        Show message
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                style={{
                  color: '#E2E8F0',
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(255,255,255,0.08)',
                }}
                title="Zoom out"
              >
                <ZoomOut size={17} />
              </button>
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                style={{
                  color: '#E2E8F0',
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(255,255,255,0.08)',
                }}
                title="Zoom in"
              >
                <ZoomIn size={17} />
              </button>
              <a
                href={currentLightboxPhoto?.downloadUrl ? resolveApiUrl(currentLightboxPhoto.downloadUrl) : lightboxUrl}
                download={currentLightboxPhoto?.name || 'image'}
                target="_blank"
                rel="noreferrer"
                style={{
                  color: '#E2E8F0',
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(255,255,255,0.08)',
                }}
                title="Download"
              >
                <Download size={17} />
              </a>
            </div>
          </div>

          {/* Center Image Stage + Edge Prev/Next Arrows */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px 64px',
              overflow: 'auto',
            }}
          >
            {lightboxPhotos.length > 1 && lightboxIdx >= 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxUrl(lightboxPhotos[(lightboxIdx - 1 + lightboxPhotos.length) % lightboxPhotos.length]);
                }}
                style={{
                  position: 'fixed',
                  left: 16,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  zIndex: 125,
                  width: 42,
                  height: 42,
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.1)',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title="Previous (Left Arrow)"
              >
                <ChevronLeft size={24} />
              </button>
            )}

            <img
              src={lightboxUrl}
              alt={currentLightboxPhoto?.name || 'Full preview'}
              onClick={(e) => e.stopPropagation()}
              style={{
                maxWidth: lightboxZoom === 1 ? '100%' : 'none',
                maxHeight: lightboxZoom === 1 ? '100%' : 'none',
                transform: `scale(${lightboxZoom})`,
                transformOrigin: 'center center',
                transition: 'transform 0.15s ease',
                borderRadius: 6,
                objectFit: 'contain',
              }}
            />

            {lightboxPhotos.length > 1 && lightboxIdx >= 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxUrl(lightboxPhotos[(lightboxIdx + 1) % lightboxPhotos.length]);
                }}
                style={{
                  position: 'fixed',
                  right: 16,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  zIndex: 125,
                  width: 42,
                  height: 42,
                  borderRadius: '50%',
                  background: 'rgba(255,255,255,0.1)',
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title="Next (Right Arrow)"
              >
                <ChevronRight size={24} />
              </button>
            )}
          </div>

          {/* Bottom Thumbnail Strip */}
          {lightboxPhotos.length > 1 && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '12px 20px 16px',
                overflowX: 'auto',
                flexShrink: 0,
              }}
            >
              {sharedPhotosInChat.map((p, idx) => {
                const url = resolveApiUrl(p.url);
                const active = idx === lightboxIdx;
                return (
                  <button
                    key={p.id || idx}
                    type="button"
                    onClick={() => setLightboxUrl(url)}
                    style={{
                      width: 58,
                      height: 46,
                      borderRadius: 6,
                      overflow: 'hidden',
                      flexShrink: 0,
                      border: active ? '2px solid #FFFFFF' : '2px solid transparent',
                      opacity: active ? 1 : 0.55,
                      transition: 'opacity 0.15s ease, border-color 0.15s ease',
                    }}
                  >
                    <img src={url} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Add People to Chat Modal */}
      {showAddPeopleModal && activeConv && (
        <div className="modal-backdrop" onClick={() => setShowAddPeopleModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {activeConv.type === 'dm' ? 'Start a group chat with ' + getConvTitle(activeConv) : 'Add people to ' + getConvTitle(activeConv)}
              </h3>
              <button className="btn-icon" onClick={() => setShowAddPeopleModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: 10, top: 12, color: 'var(--text-muted)' }} />
                <input
                  autoFocus
                  className="input"
                  placeholder="Enter name, email, or department..."
                  value={addPeopleSearch}
                  onChange={(e) => setAddPeopleSearch(e.target.value)}
                  style={{ paddingLeft: 32, borderBottom: '2px solid var(--brand-primary)' }}
                />
              </div>

              {addPeopleIds.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {allUsers
                    .filter((u) => addPeopleIds.includes(u.id))
                    .map((u) => (
                      <span
                        key={u.id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 10px',
                          borderRadius: 999,
                          background: 'var(--brand-soft)',
                          color: 'var(--brand-primary)',
                          fontSize: 12.5,
                          fontWeight: 600,
                        }}
                      >
                        {u.name}
                        <button
                          type="button"
                          onClick={() => setAddPeopleIds((p) => p.filter((x) => x !== u.id))}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                </div>
              )}

              <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                {allUsers
                  .filter(
                    (u) =>
                      !activeConv.members.some((m) => m.id === u.id) &&
                      (u.name.toLowerCase().includes(addPeopleSearch.toLowerCase()) ||
                        u.email.toLowerCase().includes(addPeopleSearch.toLowerCase()) ||
                        u.department.toLowerCase().includes(addPeopleSearch.toLowerCase()))
                  )
                  .map((u) => {
                    const sel = addPeopleIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        className={`list-item ${sel ? 'list-item--active' : ''}`}
                        onClick={() =>
                          setAddPeopleIds((prev) => (prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]))
                        }
                      >
                        <Avatar name={u.name} color={u.avatar_color} avatarUrl={u.avatar_url} size={32} status={u.status} showPresence />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: 13.5 }}>{u.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                            {u.email} • {u.department}
                          </div>
                        </div>
                        {sel && <Check size={16} color="var(--brand-primary)" />}
                      </button>
                    );
                  })}
              </div>

              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                All chat history will be visible to new members.
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setShowAddPeopleModal(false)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={addPeopleIds.length === 0}
                onClick={async () => {
                  if (activeConv.type === 'dm') {
                    const existingOther = activeConv.members.find((m) => m.id !== currentUser.id)?.id;
                    const memberIds = Array.from(new Set([...(existingOther ? [existingOther] : []), ...addPeopleIds]));
                    const res = await api.createConversation({ type: 'group', memberIds });
                    setShowAddPeopleModal(false);
                    setAddPeopleSearch('');
                    onRefreshConversations();
                    onSelectConv(res.conversationId);
                  } else {
                    await api.updateConversation(activeConv.id, { addMemberIds: addPeopleIds });
                    setShowAddPeopleModal(false);
                    setAddPeopleSearch('');
                    onRefreshConversations();
                  }
                }}
              >
                {activeConv.type === 'dm' ? 'Create Group' : 'Add'} {addPeopleIds.length > 0 ? `(${addPeopleIds.length})` : ''}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Right-Click Context Menu on Chat Messages */}
      {contextMenu && (
        <div
          className="card"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            top: contextMenu.y,
            left: contextMenu.x,
            width: 225,
            padding: 6,
            zIndex: 120,
            boxShadow: 'var(--shadow-lg)',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', padding: '4px 2px 6px', borderBottom: '1px solid var(--border-subtle)', marginBottom: 2 }}>
            {['👍', '❤️', '😂', '😮', '🔥'].map((em) => (
              <button
                key={em}
                type="button"
                className="hover-emoji-btn"
                onClick={() => {
                  api.reactMessage(contextMenu.msg.id, em);
                  setContextMenu(null);
                }}
              >
                {em}
              </button>
            ))}
            <button
              type="button"
              className="hover-action-btn"
              onClick={() => {
                setOpenReactionPickerMsgId(contextMenu.msg.id);
                setContextMenu(null);
              }}
              title="More reactions"
            >
              <SmilePlus size={14} />
            </button>
          </div>

          <button
            type="button"
            className="menu-item"
            onClick={() => {
              startReply(contextMenu.msg);
              setContextMenu(null);
            }}
          >
            <Reply size={14} /> Reply
          </button>

          {contextMenu.msg.sender_id === currentUser.id && (
            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setEditingMsgId(contextMenu.msg.id);
                setEditingText(contextMenu.msg.content);
                setContextMenu(null);
              }}
            >
              <Edit3 size={14} /> Edit
            </button>
          )}

          <button
            type="button"
            className="menu-item"
            onClick={() => {
              setForwardingMsg(contextMenu.msg);
              setContextMenu(null);
            }}
          >
            <Forward size={14} /> Forward
          </button>

          <button
            type="button"
            className="menu-item"
            onClick={() => {
              copyMessageText(contextMenu.msg);
              setContextMenu(null);
            }}
          >
            <Copy size={14} /> Copy
          </button>

          <button
            type="button"
            className="menu-item"
            onClick={() => {
              api.pinMessage(contextMenu.msg.id);
              setContextMenu(null);
            }}
          >
            <Pin size={14} /> {contextMenu.msg.is_pinned ? 'Unpin' : 'Pin for everyone'}
          </button>

          {activeConv && (
            <button
              type="button"
              className="menu-item"
              onClick={async () => {
                await api.updateConversation(activeConv.id, { markUnread: true });
                onRefreshConversations();
                setContextMenu(null);
              }}
            >
              <MailOpen size={14} /> Mark as unread
            </button>
          )}

          <button
            type="button"
            className="menu-item"
            onClick={async () => {
              const targetId = contextMenu.msg.id;
              const raw = contextMenu.msg.content;
              setContextMenu(null);
              if (raw) {
                const res = await api.aiTranslate(raw, 'spanish');
                setTranslatedTextByMsg((prev) => ({ ...prev, [targetId]: res.translated }));
              }
            }}
          >
            <Languages size={14} /> Translate
          </button>

          {contextMenu.msg.sender_id === currentUser.id && (
            <>
              <div style={{ height: 1, background: 'var(--border-subtle)', margin: '2px 0' }} />
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  setSelectMode(true);
                  setSelectedMsgIds([contextMenu.msg.id]);
                  setContextMenu(null);
                }}
              >
                <CheckSquare size={14} /> Select
              </button>
              <button
                type="button"
                className="menu-item menu-item--danger"
                onClick={() => {
                  api.deleteMessage(contextMenu.msg.id);
                  setContextMenu(null);
                }}
              >
                <Trash2 size={14} /> Delete
              </button>
            </>
          )}
        </div>
      )}

      {/* Teams-style User Profile Card Modal */}
      {profileModalUser && (
        <div className="modal-backdrop" onClick={() => setProfileModalUser(null)}>
          <div className="modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header" style={{ borderBottom: 'none', paddingBottom: 0 }}>
              <div />
              <button className="btn-icon" onClick={() => setProfileModalUser(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ paddingTop: 4 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <Avatar
                  name={profileModalUser.name}
                  color={profileModalUser.avatar_color}
                  size={68}
                  status={profileModalUser.status}
                  showPresence
                />
                <div>
                  <h3 style={{ fontSize: 20, marginBottom: 8 }}>{profileModalUser.name}</h3>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => setProfileModalUser(null)}
                      title="Message"
                    >
                      <MessageSquare size={15} />
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        onStartCall([profileModalUser.id], 'video', false);
                        setProfileModalUser(null);
                      }}
                      title="Video call"
                    >
                      <Video size={15} />
                    </button>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        onStartCall([profileModalUser.id], 'audio', false);
                        setProfileModalUser(null);
                      }}
                      title="Audio call"
                    >
                      <Phone size={15} />
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 18, borderBottom: '1px solid var(--border-subtle)', marginTop: 8 }}>
                {(['overview', 'contact'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setProfileTab(t)}
                    style={{
                      padding: '8px 2px',
                      fontSize: 13.5,
                      fontWeight: 600,
                      textTransform: 'capitalize',
                      color: profileTab === t ? 'var(--brand-primary)' : 'var(--text-secondary)',
                      borderBottom: profileTab === t ? '2px solid var(--brand-primary)' : '2px solid transparent',
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {profileTab === 'overview' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="card" style={{ padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className={`presence-dot presence-dot--${profileModalUser.status}`} style={{ position: 'static' }} />
                    <span style={{ fontSize: 13.5, fontWeight: 600, textTransform: 'capitalize' }}>
                      {profileModalUser.status === 'online' ? 'Available' : profileModalUser.status}
                    </span>
                    {profileModalUser.custom_status && (
                      <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>— {profileModalUser.custom_status}</span>
                    )}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>Contact information</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
                      <Mail size={16} color="var(--text-muted)" />
                      <div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Email</div>
                        <div style={{ color: 'var(--brand-primary)' }}>{profileModalUser.email}</div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 10, fontSize: 13.5 }}>
                  <div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Title</div>
                    <div style={{ fontWeight: 600 }}>{profileModalUser.title}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Department</div>
                    <div style={{ fontWeight: 600 }}>{profileModalUser.department}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Email</div>
                    <div style={{ fontWeight: 600 }}>{profileModalUser.email}</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Group Info & Icon Editor Modal */}
      {showGroupInfoModal && activeConv && activeConv.type === 'group' && (
        <div className="modal-backdrop" onClick={() => setShowGroupInfoModal(false)}>
          <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Group Details & Icon</h3>
              <button className="btn-icon" onClick={() => setShowGroupInfoModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ gap: 16 }}>
              <input
                ref={groupPhotoInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  const img = new Image();
                  const url = URL.createObjectURL(file);
                  img.onload = async () => {
                    URL.revokeObjectURL(url);
                    const scale = Math.min(160 / img.width, 160 / img.height, 1);
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.round(img.width * scale));
                    canvas.height = Math.max(1, Math.round(img.height * scale));
                    const ctx = canvas.getContext('2d');
                    if (!ctx) return;
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
                    await api.updateConversation(activeConv.id, { avatar_url: dataUrl });
                    onRefreshConversations();
                  };
                  img.src = url;
                }}
              />

              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <button
                  type="button"
                  onClick={() => groupPhotoInputRef.current?.click()}
                  title="Upload group icon"
                  style={{ position: 'relative', borderRadius: '50%' }}
                >
                  <Avatar
                    name={getConvTitle(activeConv)}
                    color={activeConv.avatar_color}
                    avatarUrl={activeConv.avatar_url}
                    size={62}
                  />
                  <span
                    style={{
                      position: 'absolute',
                      bottom: -2,
                      right: -2,
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      background: 'var(--bg-surface)',
                      border: '1px solid var(--border-strong)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Camera size={12} color="var(--text-primary)" />
                  </span>
                </button>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>{getConvTitle(activeConv)}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 8 }}>
                    {activeConv.members.length} members
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => groupPhotoInputRef.current?.click()}
                    >
                      <Camera size={13} /> Change Group Icon
                    </button>
                    {activeConv.avatar_url && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--danger)' }}
                        onClick={async () => {
                          await api.updateConversation(activeConv.id, { avatar_url: '' });
                          onRefreshConversations();
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  Group Badge Color
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {['#2B6CB0', '#0F766E', '#7C3AED', '#D97706', '#DC2626', '#0F172A'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={async () => {
                        await api.updateConversation(activeConv.id, { avatar_color: c, avatar_url: '' });
                        onRefreshConversations();
                      }}
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: '50%',
                        background: c,
                        border: activeConv.avatar_color === c && !activeConv.avatar_url ? '2.5px solid var(--text-primary)' : '2px solid transparent',
                      }}
                      title={`Use ${c}`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  Members ({activeConv.members.length})
                </div>
                <div style={{ maxHeight: 190, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {activeConv.members.map((m) => (
                    <div key={m.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0' }}>
                      <button
                        type="button"
                        style={{ display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', flex: 1, minWidth: 0 }}
                        onClick={() => {
                          setShowGroupInfoModal(false);
                          openUserProfile(m);
                        }}
                      >
                        <Avatar name={m.name} color={m.avatar_color} avatarUrl={m.avatar_url} size={28} status={m.status} showPresence />
                        <span style={{ fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {m.name} {m.id === currentUser.id ? '(You)' : ''}
                        </span>
                      </button>
                      {m.id !== currentUser.id && (
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ color: 'var(--danger)' }}
                          title={`Remove ${m.name}`}
                          onClick={async () => {
                            await api.updateConversation(activeConv.id, { removeMemberId: m.id });
                            onRefreshConversations();
                          }}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
