import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  PhoneOff,
  MessageSquare,
  Users,
  Maximize2,
  Minimize2,
  CircleDot,
  Sparkles,
  LayoutGrid,
  User as UserIcon,
  Volume2,
  VolumeX,
  PhoneIncoming,
  Send,
  UserPlus,
  Check,
  ChevronDown,
  FileText,
  Smile,
} from 'lucide-react';
import { Avatar } from './Avatar';
import {
  MeetingAiPanel,
  type MeetingActionItem,
  type MeetingAnalysisState,
  type TranscriptSegment,
} from './MeetingAiPanel';
import { getSocket } from '../services/socket';
import { api, getToken, resolveApiUrl } from '../services/api';
import { fixWebmDuration } from '../utils/fixWebmDuration';
import type { User } from '../types';

export interface ActiveCallSession {
  callId: string;
  mode: 'outgoing' | 'incoming' | 'active' | 'meeting';
  type: 'audio' | 'video';
  isGroup: boolean;
  title: string;
  caller?: User;
  targetUserIds: string[];
  meetingCode?: string;
}

interface Props {
  session: ActiveCallSession;
  currentUser: User;
  allUsers: User[];
  onClose: () => void;
  onUpdateSession: (next: ActiveCallSession) => void;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
};

export const WebRTCCallModal: React.FC<Props> = ({
  session,
  currentUser,
  allUsers,
  onClose,
  onUpdateSession,
}) => {
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(session.type === 'audio');
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [viewMode, setViewMode] = useState<'gallery' | 'speaker'>('gallery');
  const [fullscreen, setFullscreen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingBy, setRecordingBy] = useState<string | null>(null);
  const [sidePanel, setSidePanel] = useState<'none' | 'chat' | 'participants' | 'ai'>('none');
  const [aiPanelMode, setAiPanelMode] = useState<'transcript' | 'assistant'>('assistant');
  const [aiRequestedTab, setAiRequestedTab] = useState<'transcript' | 'summary' | 'actions' | 'decisions' | 'ask'>('summary');
  const [chatMsgs, setChatMsgs] = useState<Array<{ id: string; sender: { name: string }; text: string; fileUrl?: string; fileName?: string }>>([]);
  const [chatInput, setChatInput] = useState('');
  const [reactions, setReactions] = useState<Array<{ id: number; name: string; emoji: string }>>([]);
  const [showReactionsMenu, setShowReactionsMenu] = useState(false);
  const [remotePeers, setRemotePeers] = useState<Record<string, MediaStream>>({});
  const [transcriptSegments, setTranscriptSegments] = useState<TranscriptSegment[]>([]);
  const [transcriptionEnabled, setTranscriptionEnabled] = useState(false);
  const [transcriptionPaused, setTranscriptionPaused] = useState(false);
  const [transcriptionLanguage, setTranscriptionLanguage] = useState('en-US');
  const [transcriptionBy, setTranscriptionBy] = useState<string | null>(null);
  const [hasConsented, setHasConsented] = useState<boolean | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<MeetingAnalysisState | null>(null);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [speechStatus, setSpeechStatus] = useState<string | null>(null);
  const [autoDownloadOnEnd, setAutoDownloadOnEnd] = useState(false);
  const [hasTranscriptRecording, setHasTranscriptRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [expandedTileId, setExpandedTileId] = useState<string | null>(null);
  const [minimized, setMinimized] = useState(false);
  const [inviteSearch, setInviteSearch] = useState('');
  const [invitedIds, setInvitedIds] = useState<string[]>([]);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const transcriptRecorderRef = useRef<MediaRecorder | null>(null);
  const transcriptChunksRef = useRef<Blob[]>([]);
  const transcriptRecordingBlobRef = useRef<Blob | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pendingOfferPeersRef = useRef<string[]>([]);
  const callStartedAtRef = useRef<string>(new Date().toISOString());
  const consentListRef = useRef<Array<{ userId: string; name: string; consentedAt: string }>>([]);
  const finalizedRef = useRef(false);
  const segmentsRef = useRef<TranscriptSegment[]>([]);
  segmentsRef.current = transcriptSegments;
  const remotePeersRef = useRef<Record<string, MediaStream>>({});
  remotePeersRef.current = remotePeers;
  const camOffRef = useRef(camOff);
  camOffRef.current = camOff;
  const screenSharingRef = useRef(screenSharing);
  screenSharingRef.current = screenSharing;
  const transcriptCanvasTimerRef = useRef<number | null>(null);
  const transcriptVideoElsRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const transcriptAudioCtxRef = useRef<AudioContext | null>(null);

  // When caller is on the outgoing ring screen and callee accepts, enter active room and queue WebRTC offer
  useEffect(() => {
    if (session.mode !== 'outgoing') return;
    const sock = getSocket();
    if (!sock) return;
    const onOutgoingAccepted = ({ callId, userId }: { callId?: string; userId: string }) => {
      if (callId && callId !== session.callId) return;
      if (userId && !pendingOfferPeersRef.current.includes(userId)) {
        pendingOfferPeersRef.current.push(userId);
      }
      onUpdateSession({ ...session, mode: 'active' });
    };
    sock.on('call:accepted', onOutgoingAccepted);
    return () => {
      sock.off('call:accepted', onOutgoingAccepted);
    };
  }, [session.mode, session.callId]);

  // Elapsed timer when active + leave call cleanly on tab close/refresh
  useEffect(() => {
    if (session.mode !== 'active' && session.mode !== 'meeting') return;
    const id = window.setInterval(() => setElapsed((s) => s + 1), 1000);
    const onUnload = () => {
      const roomCode = session.meetingCode || session.callId;
      getSocket()?.emit('meeting:leave', { meetingCode: roomCode });
      if (!session.meetingCode) {
        getSocket()?.emit('call:end', { callId: session.callId });
      }
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [session.mode, session.callId, session.meetingCode]);

  // Close call modal immediately in ANY mode (outgoing, incoming, active) if remote cuts or rejects
  useEffect(() => {
    const sock = getSocket();
    if (!sock) return;
    const onRemoteEnd = ({ callId }: { callId?: string }) => {
      if (!callId || callId === session.callId) {
        cleanupMedia();
        onClose();
      }
    };
    sock.on('call:rejected', onRemoteEnd);
    sock.on('call:ended', onRemoteEnd);
    return () => {
      sock.off('call:rejected', onRemoteEnd);
      sock.off('call:ended', onRemoteEnd);
    };
  }, [session.callId]);

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const acquireLocalMedia = async (wantVideo: boolean): Promise<MediaStream> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: wantVideo });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      return stream;
    } catch {
      // Fallback: try audio-only, or synthetic canvas stream so WebRTC still connects cleanly without hardware
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        localStreamRef.current = audioOnly;
        return audioOnly;
      } catch {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(0, 0, 640, 360);
        }
        const fallback = canvas.captureStream(1);
        localStreamRef.current = fallback;
        return fallback;
      }
    }
  };

  const createPeerConnection = (peerUserId: string, stream: MediaStream): RTCPeerConnection => {
    const existing = peersRef.current.get(peerUserId);
    if (existing) existing.close();

    const pc = new RTCPeerConnection(ICE_SERVERS);
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        getSocket()?.emit('webrtc:ice-candidate', {
          callId: session.callId,
          targetUserId: peerUserId,
          candidate: ev.candidate,
        });
      }
    };

    pc.ontrack = (ev) => {
      const [remoteStream] = ev.streams;
      if (remoteStream) {
        setRemotePeers((prev) => ({ ...prev, [peerUserId]: remoteStream }));
      }
    };

    peersRef.current.set(peerUserId, pc);
    return pc;
  };

  useEffect(() => {
    if (session.mode !== 'active' && session.mode !== 'meeting') return;
    const sock = getSocket();
    if (!sock) return;

    let mounted = true;

    const init = async () => {
      const stream = await acquireLocalMedia(session.type === 'video');
      if (!mounted) return;

      sock.emit('meeting:join', { meetingCode: session.meetingCode || session.callId });

      const onAccepted = async ({ userId }: { userId: string }) => {
        setInvitedIds((prev) => prev.filter((id) => id !== userId));
        const pc = createPeerConnection(userId, stream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sock.emit('webrtc:offer', { callId: session.callId, targetUserId: userId, offer });
      };

      const onInvited = ({ callId, targetUserId }: { callId?: string; targetUserId: string }) => {
        if (callId && callId !== session.callId) return;
        setInvitedIds((prev) => (prev.includes(targetUserId) ? prev : [...prev, targetUserId]));
      };

      const onParticipantLeft = ({ callId, userId }: { callId?: string; userId: string }) => {
        if (callId && callId !== session.callId) return;
        const pc = peersRef.current.get(userId);
        if (pc) {
          pc.close();
          peersRef.current.delete(userId);
        }
        setRemotePeers((prev) => {
          const next = { ...prev };
          delete next[userId];
          return next;
        });
        setInvitedIds((prev) => prev.filter((id) => id !== userId));
        setExpandedTileId((cur) => (cur === userId ? null : cur));
      };

      const onParticipantDeclined = ({ callId, userId }: { callId?: string; userId: string }) => {
        if (callId && callId !== session.callId) return;
        setInvitedIds((prev) => prev.filter((id) => id !== userId));
      };

      // Send offers to any peers who accepted while we were on the outgoing ring screen
      const queuedPeers = pendingOfferPeersRef.current.splice(0);
      for (const peerId of queuedPeers) {
        await onAccepted({ userId: peerId });
      }

      const onOffer = async ({ fromUserId, offer }: { fromUserId: string; offer: RTCSessionDescriptionInit }) => {
        const pc = createPeerConnection(fromUserId, stream);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sock.emit('webrtc:answer', { callId: session.callId, targetUserId: fromUserId, answer });
      };

      const onAnswer = async ({ fromUserId, answer }: { fromUserId: string; answer: RTCSessionDescriptionInit }) => {
        const pc = peersRef.current.get(fromUserId);
        if (pc && pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(answer)).catch(() => {});
        }
      };

      const onIce = async ({ fromUserId, candidate }: { fromUserId: string; candidate: RTCIceCandidateInit }) => {
        const pc = peersRef.current.get(fromUserId);
        if (pc) await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      };

      const onMeetingUserJoined = async ({ user }: { user: User }) => {
        if (!user || user.id === currentUser.id) return;
        const pc = createPeerConnection(user.id, stream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sock.emit('webrtc:offer', { callId: session.callId, targetUserId: user.id, offer });
      };

      const onMeetingChat = (msg: { id: string; sender: { name: string }; text: string; fileUrl?: string; fileName?: string }) => {
        setChatMsgs((prev) => [...prev, msg]);
      };

      const onRecordingState = ({ userName, isRecording }: { userName: string; isRecording: boolean }) => {
        setRecordingBy(isRecording ? userName : null);
      };

      const onReaction = ({ name, emoji }: { name: string; emoji: string }) => {
        const rid = Date.now() + Math.random();
        setReactions((prev) => [...prev, { id: rid, name, emoji }]);
        setTimeout(() => setReactions((prev) => prev.filter((r) => r.id !== rid)), 2500);
      };

      const onForceMute = () => {
        localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
        setMicMuted(true);
      };

      const onTranscriptionState = ({
        callId,
        enabled,
        paused,
        language,
        startedByName,
      }: {
        callId?: string;
        enabled: boolean;
        paused: boolean;
        language?: string;
        startedByName?: string;
      }) => {
        if (callId && callId !== session.callId && callId !== session.meetingCode) return;
        setTranscriptionEnabled(enabled);
        setTranscriptionPaused(paused);
        if (language) setTranscriptionLanguage(language);
        setTranscriptionBy(enabled ? startedByName || 'Participant' : null);
      };

      const onTranscriptionConsent = ({
        userId: uid,
        userName,
        consented,
      }: {
        userId: string;
        userName: string;
        consented: boolean;
      }) => {
        if (consented && !consentListRef.current.some((c) => c.userId === uid)) {
          consentListRef.current.push({ userId: uid, name: userName, consentedAt: new Date().toISOString() });
        }
      };

      const onTranscriptSegment = (seg: TranscriptSegment) => {
        setTranscriptSegments((prev) =>
          prev.some((x) => x.id === seg.id) ? prev.map((x) => (x.id === seg.id ? seg : x)) : [...prev, seg]
        );
      };

      const onEnded = () => {
        void finalizeAiMeeting();
        cleanupMedia();
        onClose();
      };

      sock.on('call:accepted', onAccepted);
      sock.on('call:invited', onInvited);
      sock.on('call:participant-left', onParticipantLeft);
      sock.on('call:participant-declined', onParticipantDeclined);
      sock.on('webrtc:offer', onOffer);
      sock.on('webrtc:answer', onAnswer);
      sock.on('webrtc:ice-candidate', onIce);
      sock.on('meeting:user-joined', onMeetingUserJoined);
      sock.on('meeting:chat', onMeetingChat);
      sock.on('call:recording-state', onRecordingState);
      sock.on('meeting:reaction', onReaction);
      sock.on('meeting:force-mute', onForceMute);
      sock.on('ai:transcription-state', onTranscriptionState);
      sock.on('ai:transcription-consent', onTranscriptionConsent);
      sock.on('ai:transcript-segment', onTranscriptSegment);
      sock.on('call:ended', onEnded);

      return () => {
        sock.off('call:accepted', onAccepted);
        sock.off('call:invited', onInvited);
        sock.off('call:participant-left', onParticipantLeft);
        sock.off('call:participant-declined', onParticipantDeclined);
        sock.off('webrtc:offer', onOffer);
        sock.off('webrtc:answer', onAnswer);
        sock.off('webrtc:ice-candidate', onIce);
        sock.off('meeting:user-joined', onMeetingUserJoined);
        sock.off('meeting:chat', onMeetingChat);
        sock.off('call:recording-state', onRecordingState);
        sock.off('meeting:reaction', onReaction);
        sock.off('meeting:force-mute', onForceMute);
        sock.off('ai:transcription-state', onTranscriptionState);
        sock.off('ai:transcription-consent', onTranscriptionConsent);
        sock.off('ai:transcript-segment', onTranscriptSegment);
        sock.off('call:ended', onEnded);
      };
    };

    const cleanupPromise = init();
    return () => {
      mounted = false;
      cleanupPromise.then((fn) => fn && fn());
      cleanupMedia();
    };
  }, [session.mode, session.callId]);

  const cleanupMedia = () => {
    stopTranscriptCanvas();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    peersRef.current.forEach((pc) => pc.close());
    peersRef.current.clear();
  };

  const toggleMic = () => {
    const next = !micMuted;
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    setMicMuted(next);
    getSocket()?.emit('call:media-state', { callId: session.callId, audioMuted: next });
  };

  const toggleCam = () => {
    const next = !camOff;
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = !next));
    setCamOff(next);
    getSocket()?.emit('call:media-state', { callId: session.callId, videoOff: next });
  };

  const toggleScreenShare = async () => {
    const sock = getSocket();
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      const stream = await acquireLocalMedia(!camOff);
      const vTrack = stream.getVideoTracks()[0];
      peersRef.current.forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && vTrack) sender.replaceTrack(vTrack);
      });
      setScreenSharing(false);
      sock?.emit('call:media-state', { callId: session.callId, screenSharing: false });
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = displayStream;
      const screenTrack = displayStream.getVideoTracks()[0];
      if (localVideoRef.current) localVideoRef.current.srcObject = displayStream;

      for (const [peerUserId, pc] of peersRef.current.entries()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, displayStream);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sock?.emit('webrtc:offer', { callId: session.callId, targetUserId: peerUserId, offer });
        }
      }

      screenTrack.onended = () => {
        setScreenSharing(false);
        sock?.emit('call:media-state', { callId: session.callId, screenSharing: false });
      };
      setScreenSharing(true);
      sock?.emit('call:media-state', { callId: session.callId, screenSharing: true });
    } catch {
      // user cancelled screen picker
    }
  };

  const toggleRecording = () => {
    const sock = getSocket();
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      setRecordingBy(null);
      sock?.emit('call:recording-state', { callId: session.callId, meetingCode: session.meetingCode, isRecording: false });
      return;
    }
    if (!localStreamRef.current) return;
    try {
      const mr = new MediaRecorder(localStreamRef.current);
      recordedChunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      mr.onstop = async () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        const fileName = `connectors-call-recording-${Date.now()}.webm`;

        // Upload to server Files library so it is saved & shareable like Teams
        try {
          const uploaded = await api.uploadFile(blob, fileName, { permissions: 'team' });
          const fileUrl = resolveApiUrl(`/api/files/${uploaded.file.id}/preview?token=${getToken()}`);
          sock?.emit('meeting:chat', {
            meetingCode: session.meetingCode || session.callId,
            text: `Saved call recording: ${fileName}`,
            fileUrl,
            fileName,
          });
          setSidePanel('chat');
        } catch {
          // fallback to local download only
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
      };
      recorderRef.current = mr;
      mr.start();
      setRecording(true);
      setRecordingBy(currentUser.name);
      sock?.emit('call:recording-state', { callId: session.callId, meetingCode: session.meetingCode, isRecording: true });
    } catch {
      alert('Call recording is not supported for this stream in the current browser.');
    }
  };

  // Real-time Speech-to-Text capture (Web Speech API + optional Whisper chunk fallback)
  const speechRecCtor =
    typeof window !== 'undefined'
      ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      : null;
  const speechSupported = Boolean(speechRecCtor);

  const formatTranscriptSentence = (raw: string): string => {
    let text = raw.replace(/\s+/g, ' ').trim();
    if (!text) return '';
    // Capitalize standalone "i" and first character (preserve intentional repeated words like "no no", "yes yes")
    text = text.replace(/\bi\b/g, 'I');
    text = text.charAt(0).toUpperCase() + text.slice(1);
    // Add smart ending punctuation for multi-word sentences lacking punctuation
    if (!/[.!?]$/.test(text) && text.split(' ').length >= 3) {
      const isQuestion = /^(who|what|where|when|why|how|can|could|would|will|is|are|do|did|should|have|has)\b/i.test(text);
      text += isQuestion ? '?' : '.';
    }
    return text;
  };

  const refineSpokenTranscript = (res: any, isFinal = true): string => {
    const alts: string[] = [];
    for (let k = 0; k < Math.min(res.length || 0, 3); k++) {
      const t = String(res[k]?.transcript || '').trim();
      if (t) alts.push(t);
    }
    const primary = alts[0] || '';
    const domainTerms = /\b(wordpress|woocommerce|elementor|yoast|github|vercel|render|asana|jira|figma|webrtc|connectors|typescript|javascript|react|postgresql|neon)\b/i;
    const domainMatch = alts.find(
      (a) => domainTerms.test(a) && a.split(/\s+/).length >= Math.max(1, primary.split(/\s+/).length - 1)
    );
    let best = domainMatch || primary;
    const phoneticFixes: Array<[RegExp, string]> = [
      [/\b(world\s*place|word\s*place|word\s*press|ward\s*press)\b/gi, 'WordPress'],
      [/\b(woo\s*commerce)\b/gi, 'WooCommerce'],
      [/\b(git\s*hub)\b/gi, 'GitHub'],
      [/\b(fig\s*ma)\b/gi, 'Figma'],
      [/\b(web\s*rtc)\b/gi, 'WebRTC'],
      [/\b(type\s*script)\b/gi, 'TypeScript'],
      [/\b(java\s*script)\b/gi, 'JavaScript'],
      [/\b(post\s*gre\s*sql|postgres\s*sql)\b/gi, 'PostgreSQL'],
      [/\b(ver\s*cel)\b/gi, 'Vercel'],
    ];
    for (const [pat, rep] of phoneticFixes) {
      best = best.replace(pat, rep);
    }
    return isFinal ? formatTranscriptSentence(best) : best.replace(/\s+/g, ' ').trim();
  };

  useEffect(() => {
    const isRoomLive = session.mode === 'active' || session.mode === 'meeting';
    if (!isRoomLive || !transcriptionEnabled || transcriptionPaused || hasConsented !== true) {
      setInterimText('');
      setSpeechStatus(null);
      return;
    }
    if (micMuted) {
      setInterimText('');
      setSpeechStatus('Your microphone is muted — unmute to transcribe your voice.');
      return;
    }

    let stopped = false;
    let recognition: any = null;
    let chunkTimer: number | null = null;
    let restartTimer: number | null = null;
    let watchdogTimer: number | null = null;
    let latestInterim = '';
    let lastActivityAt = Date.now();

    if (speechRecCtor) {
      const scheduleRestart = (delayMs: number) => {
        if (stopped) return;
        if (restartTimer) window.clearTimeout(restartTimer);
        restartTimer = window.setTimeout(() => {
          restartTimer = null;
          startRec();
        }, delayMs);
      };

      const startRec = () => {
        if (stopped) return;
        try {
          if (recognition) {
            try {
              recognition.onend = null;
              recognition.onerror = null;
              recognition.onresult = null;
              recognition.abort();
            } catch {}
            recognition = null;
          }
          lastActivityAt = Date.now();
          const rec = new speechRecCtor();
          recognition = rec;
          rec.continuous = true;
          rec.interimResults = true;
          rec.maxAlternatives = 3;
          rec.lang = transcriptionLanguage || 'en-US';
          rec.onstart = () => {
            lastActivityAt = Date.now();
            setSpeechStatus('Listening to your microphone...');
          };
          rec.onaudiostart = () => {
            lastActivityAt = Date.now();
          };
          rec.onsoundstart = () => {
            lastActivityAt = Date.now();
          };
          rec.onspeechstart = () => {
            lastActivityAt = Date.now();
          };
          rec.onresult = (ev: any) => {
            lastActivityAt = Date.now();
            let liveInterim = '';
            for (let i = ev.resultIndex; i < ev.results.length; i++) {
              const res = ev.results[i];
              const transcript = refineSpokenTranscript(res, Boolean(res.isFinal));
              if (!transcript) continue;
              if (res.isFinal) {
                latestInterim = '';
                setInterimText('');
                emitAndAppendSegment(transcript);
              } else {
                liveInterim += (liveInterim ? ' ' : '') + transcript;
              }
            }
            latestInterim = liveInterim;
            setInterimText(liveInterim);
          };
          rec.onerror = (ev: any) => {
            lastActivityAt = Date.now();
            const err = String(ev?.error || 'error');
            if (err === 'not-allowed' || err === 'service-not-allowed') {
              setSpeechStatus('Microphone / Speech permission blocked in browser.');
              stopped = true;
            } else if (err === 'network') {
              setSpeechStatus('Speech service network error — reconnecting...');
            } else if (err === 'audio-capture') {
              setSpeechStatus('No working microphone detected for speech capture.');
            } else if (err !== 'no-speech' && err !== 'aborted') {
              setSpeechStatus(`Speech status: ${err}`);
            }
          };
          rec.onend = () => {
            if (recognition === rec) recognition = null;
            if (latestInterim.trim()) {
              emitAndAppendSegment(latestInterim);
              latestInterim = '';
              setInterimText('');
            }
            if (!stopped) {
              scheduleRestart(40);
            }
          };
          rec.start();
        } catch {
          recognition = null;
          scheduleRestart(500);
        }
      };
      startRec();

      // Watchdog: Chrome's continuous SpeechRecognition can silently stall after ~60s;
      // if no audio/result/end event fires for 20s, recycle the recognizer automatically.
      watchdogTimer = window.setInterval(() => {
        if (stopped) return;
        if (Date.now() - lastActivityAt > 20000) {
          if (latestInterim.trim()) {
            emitAndAppendSegment(latestInterim);
            latestInterim = '';
            setInterimText('');
          }
          startRec();
        }
      }, 10000);
    } else if (localStreamRef.current && localStreamRef.current.getAudioTracks().length > 0 && typeof MediaRecorder !== 'undefined') {
      // Chunked audio STT fallback
      setSpeechStatus('Using chunked audio transcription fallback...');
      const audioStream = new MediaStream(localStreamRef.current.getAudioTracks());
      const captureChunk = () => {
        if (stopped) return;
        try {
          const mr = new MediaRecorder(audioStream);
          const chunks: Blob[] = [];
          mr.ondataavailable = (e) => {
            if (e.data.size > 0) chunks.push(e.data);
          };
          mr.onstop = async () => {
            if (stopped || chunks.length === 0) return;
            const blob = new Blob(chunks, { type: 'audio/webm' });
            if (blob.size < 800) return;
            const r = await api.sttChunk(blob, transcriptionLanguage).catch(() => ({ text: '', provider: '' }));
            if (r.text) {
              getSocket()?.emit('ai:transcript-segment', {
                id: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                callId: session.callId,
                meetingCode: session.meetingCode,
                text: r.text,
                language: transcriptionLanguage,
                timestampMs: Date.now(),
              });
            }
          };
          mr.start();
          window.setTimeout(() => {
            if (mr.state === 'recording') mr.stop();
          }, 5500);
        } catch {
          // ignore unsupported audio recorder
        }
      };
      captureChunk();
      chunkTimer = window.setInterval(captureChunk, 6000);
    }

    return () => {
      stopped = true;
      if (restartTimer) window.clearTimeout(restartTimer);
      if (watchdogTimer) window.clearInterval(watchdogTimer);
      if (chunkTimer) window.clearInterval(chunkTimer);
      if (latestInterim.trim()) {
        emitAndAppendSegment(latestInterim);
        latestInterim = '';
      }
      try {
        recognition?.abort();
      } catch {}
    };
  }, [session.mode, session.callId, transcriptionEnabled, transcriptionPaused, hasConsented, micMuted, transcriptionLanguage]);

  const emitAndAppendSegment = (rawText: string) => {
    const clean = formatTranscriptSentence(rawText);
    if (!clean) return;
    const nowMs = Date.now();
    const prevList = segmentsRef.current;
    const lastSeg = prevList[prevList.length - 1];

    // Skip duplicate echo from same speaker within 6 seconds
    if (
      lastSeg &&
      lastSeg.speakerId === currentUser.id &&
      nowMs - lastSeg.timestampMs < 6000 &&
      lastSeg.text.toLowerCase().replace(/[.!?]+$/, '') === clean.toLowerCase().replace(/[.!?]+$/, '')
    ) {
      return;
    }

    // Merge short consecutive utterances from the same speaker within 5 seconds for cleaner readability
    const canMerge =
      lastSeg &&
      lastSeg.speakerId === currentUser.id &&
      nowMs - lastSeg.timestampMs < 5000 &&
      lastSeg.text.length + clean.length < 160;

    const seg: TranscriptSegment = canMerge
      ? {
          ...lastSeg,
          text: formatTranscriptSentence(`${lastSeg.text.replace(/[.!?]+$/, '')} ${clean.charAt(0).toLowerCase() + clean.slice(1)}`),
        }
      : {
          id: `seg-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
          speakerId: currentUser.id,
          speakerName: currentUser.name,
          text: clean,
          language: transcriptionLanguage,
          timestampMs: nowMs,
        };

    setTranscriptSegments((prev) =>
      prev.some((x) => x.id === seg.id) ? prev.map((x) => (x.id === seg.id ? seg : x)) : [...prev, seg]
    );
    getSocket()?.emit('ai:transcript-segment', {
      ...seg,
      callId: session.callId,
      meetingCode: session.meetingCode,
    });
  };

  const stopTranscriptCanvas = () => {
    if (transcriptCanvasTimerRef.current) {
      window.clearInterval(transcriptCanvasTimerRef.current);
      transcriptCanvasTimerRef.current = null;
    }
    transcriptVideoElsRef.current.forEach((v) => {
      try {
        v.pause();
        v.srcObject = null;
      } catch {}
    });
    transcriptVideoElsRef.current.clear();
    if (transcriptAudioCtxRef.current) {
      try {
        void transcriptAudioCtxRef.current.close();
      } catch {}
      transcriptAudioCtxRef.current = null;
    }
  };

  const stopTranscriptRecorder = (): Promise<Blob | null> =>
    new Promise((resolve) => {
      stopTranscriptCanvas();
      const mr = transcriptRecorderRef.current;
      if (!mr || mr.state === 'inactive') {
        resolve(transcriptRecordingBlobRef.current);
        return;
      }
      mr.onstop = async () => {
        const mime = mr.mimeType && mr.mimeType.includes('audio') && !mr.mimeType.includes('video')
          ? 'audio/webm'
          : 'video/webm';
        const rawBlob = transcriptChunksRef.current.length > 0 ? new Blob(transcriptChunksRef.current, { type: mime }) : null;
        const durMs = Math.max(1000, Date.now() - new Date(callStartedAtRef.current).getTime());
        const blob = rawBlob ? await fixWebmDuration(rawBlob, durMs) : null;
        transcriptRecordingBlobRef.current = blob;
        if (blob) setHasTranscriptRecording(true);
        transcriptRecorderRef.current = null;
        resolve(blob);
      };
      try {
        if (mr.state === 'recording' && typeof mr.requestData === 'function') {
          mr.requestData();
        }
        mr.stop();
      } catch {
        resolve(transcriptRecordingBlobRef.current);
      }
    });

  const downloadTranscriptAndRecording = async () => {
    const baseName = (session.title || 'meeting').replace(/[^a-z0-9-_]+/gi, '_');
    if (segmentsRef.current.length > 0) {
      const txt = segmentsRef.current
        .map(
          (s) =>
            `${new Date(s.timestampMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })} – ${s.speakerName}: ${s.text}`
        )
        .join('\n');
      const blob = new Blob([`Meeting: ${session.title}\n\n${txt}`], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}_transcript.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
    const recBlob = await stopTranscriptRecorder();
    if (recBlob && recBlob.size > 0) {
      const url = URL.createObjectURL(recBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${baseName}_recording.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
  };

  const finalizeAiMeeting = async () => {
    const recBlob = await stopTranscriptRecorder();
    if (finalizedRef.current) return;
    if (segmentsRef.current.length === 0 && !recBlob) return;
    finalizedRef.current = true;

    if (autoDownloadOnEnd) {
      await downloadTranscriptAndRecording();
    }

    const partIds = Array.from(new Set([currentUser.id, ...session.targetUserIds, ...Object.keys(remotePeers)]));
    const partObjs = partIds.map((id) => {
      const u = id === currentUser.id ? currentUser : allUsers.find((x) => x.id === id);
      return { id, name: u?.name || 'Participant' };
    });
    const endedAtIso = new Date().toISOString();
    const hasRec = Boolean(recBlob && recBlob.size > 0);

    window.dispatchEvent(
      new CustomEvent('connectors:meeting-processing', {
        detail: {
          title: session.title,
          startedAt: callStartedAtRef.current,
          endedAt: endedAtIso,
          durationSeconds: elapsed,
          participants: partObjs,
          uploadProgress: hasRec ? 0 : undefined,
          hasRecording: hasRec,
        },
      })
    );

    try {
      const finalized = await api.finalizeMeetingAi({
        roomId: session.callId,
        meetingCode: session.meetingCode,
        title: session.title,
        callType: session.type,
        isGroup: session.isGroup,
        participants: partObjs,
        startedAt: callStartedAtRef.current,
        endedAt: endedAtIso,
        durationSeconds: elapsed,
        segments: segmentsRef.current,
        consentList: consentListRef.current,
        hasRecording: hasRec,
      });

      if (hasRec && recBlob && finalized?.id) {
        const ext = recBlob.type.includes('mp4') ? 'mp4' : 'webm';
        const baseName = (session.title || 'meeting').replace(/[^a-z0-9-_]+/gi, '_');
        await api
          .uploadMeetingRecording(finalized.id, recBlob, `${baseName}_recording.${ext}`, (pct) => {
            window.dispatchEvent(new CustomEvent('connectors:meeting-upload-progress', { detail: { pct } }));
          })
          .catch(() => {});
      }

      if (finalized?.id) {
        window.dispatchEvent(new CustomEvent('connectors:meeting-ready', { detail: { recordId: finalized.id } }));
      }
      window.dispatchEvent(new CustomEvent('connectors:meeting-finalized'));
    } catch (err: any) {
      window.dispatchEvent(
        new CustomEvent('connectors:meeting-processing', {
          detail: {
            title: session.title,
            startedAt: callStartedAtRef.current,
            endedAt: endedAtIso,
            durationSeconds: elapsed,
            participants: partObjs,
            error: err?.message || 'Could not finalize meeting summary. Please check Meeting History.',
          },
        })
      );
    }
  };

  const handleEndCall = async () => {
    await finalizeAiMeeting();
    const roomCode = session.meetingCode || session.callId;
    getSocket()?.emit('meeting:leave', { meetingCode: roomCode });
    if (!session.meetingCode) {
      getSocket()?.emit('call:end', { callId: session.callId });
    }
    cleanupMedia();
    onClose();
  };

  const handleAccept = (withVideo: boolean) => {
    getSocket()?.emit('call:accept', { callId: session.callId });
    onUpdateSession({ ...session, mode: 'active', type: withVideo ? 'video' : 'audio' });
  };

  const handleDecline = () => {
    getSocket()?.emit('call:reject', { callId: session.callId, callerId: session.caller?.id });
    onClose();
  };

  const refreshAiAnalysis = async () => {
    setAiAnalyzing(true);
    try {
      const partNames = [
        currentUser.name,
        ...Object.keys(remotePeers).map((id) => allUsers.find((u) => u.id === id)?.name || 'Participant'),
      ];
      const res = await api.analyzeMeetingAi({
        title: session.title,
        segments: segmentsRef.current,
        participantNames: partNames,
      });
      setAiAnalysis(res);
    } finally {
      setAiAnalyzing(false);
    }
  };

  const buildTranscriptMediaStream = (): MediaStream | null => {
    const outTracks: MediaStreamTrack[] = [];

    // Composite call canvas (1280x720) so all joined participants (video feeds, avatar tiles, and screen share) appear in the recording
    if (typeof document !== 'undefined') {
      stopTranscriptCanvas();
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');

      const getOrBindVideo = (key: string, stream: MediaStream | null): HTMLVideoElement | null => {
        if (!stream || stream.getVideoTracks().length === 0) return null;
        let v = transcriptVideoElsRef.current.get(key);
        if (!v) {
          v = document.createElement('video');
          v.muted = true;
          v.playsInline = true;
          v.autoplay = true;
          transcriptVideoElsRef.current.set(key, v);
        }
        if (v.srcObject !== stream) {
          v.srcObject = stream;
          void v.play().catch(() => {});
        }
        return v;
      };

      const drawTile = (
        x: number,
        y: number,
        w: number,
        h: number,
        name: string,
        color: string,
        stream: MediaStream | null,
        videoKey: string,
        hideVideo: boolean
      ) => {
        if (!ctx) return;
        ctx.save();
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 14);
        ctx.fill();
        ctx.stroke();
        ctx.clip();

        const hasLiveVid =
          !hideVideo &&
          Boolean(stream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled));
        const vidEl = hasLiveVid ? getOrBindVideo(videoKey, stream) : null;

        if (vidEl && vidEl.readyState >= 2 && vidEl.videoWidth > 0) {
          const scale = Math.max(w / vidEl.videoWidth, h / vidEl.videoHeight);
          const dw = vidEl.videoWidth * scale;
          const dh = vidEl.videoHeight * scale;
          ctx.drawImage(vidEl, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        } else {
          // Avatar circle + initials
          const r = Math.min(w, h) * 0.16;
          const cx = x + w / 2;
          const cy = y + h / 2 - 10;
          ctx.fillStyle = color || '#2B6CB0';
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();

          const initials = name
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0].toUpperCase())
            .join('') || 'U';
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `bold ${Math.max(18, Math.round(r * 0.72))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(initials, cx, cy);
        }

        // Name badge
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.font = '600 16px sans-serif';
        const labelW = Math.min(w - 24, ctx.measureText(name).width + 20);
        ctx.beginPath();
        ctx.roundRect(x + 12, y + h - 40, labelW, 28, 8);
        ctx.fill();
        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(name, x + 22, y + h - 26, w - 40);
        ctx.restore();
      };

      const renderFrame = () => {
        if (!ctx) return;
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        const peers = Object.entries(remotePeersRef.current);
        const tiles: Array<{ id: string; name: string; color: string; stream: MediaStream | null; hideVideo: boolean }> = [
          {
            id: currentUser.id,
            name: `${currentUser.name} (You)`,
            color: currentUser.avatar_color || '#2B6CB0',
            stream: localStreamRef.current,
            hideVideo: camOffRef.current,
          },
          ...peers.map(([pid, pStream]) => {
            const u = allUsers.find((x) => x.id === pid);
            return {
              id: pid,
              name: u?.name || 'Participant',
              color: u?.avatar_color || '#0D9488',
              stream: pStream,
              hideVideo: false,
            };
          }),
        ];

        const hasScreen = Boolean(screenSharingRef.current && screenStreamRef.current?.getVideoTracks().some((t) => t.readyState === 'live'));
        const pad = 20;
        if (hasScreen && screenStreamRef.current) {
          const mainW = canvas.width - pad * 2;
          const mainH = canvas.height - 170;
          drawTile(pad, pad, mainW, mainH, `${currentUser.name} (Screen)`, '#2B6CB0', screenStreamRef.current, 'screen', false);
          const stripY = pad + mainH + 14;
          const thumbW = Math.min(220, Math.floor((mainW - (tiles.length - 1) * 12) / Math.max(1, tiles.length)));
          tiles.forEach((t, idx) => {
            drawTile(pad + idx * (thumbW + 12), stripY, thumbW, 118, t.name, t.color, t.stream, `p-${t.id}`, t.hideVideo);
          });
        } else {
          const count = tiles.length;
          const cols = count <= 1 ? 1 : count <= 4 ? 2 : 3;
          const rows = Math.ceil(count / cols);
          const cellW = Math.floor((canvas.width - pad * (cols + 1)) / cols);
          const cellH = Math.floor((canvas.height - pad * (rows + 1)) / rows);
          tiles.forEach((t, idx) => {
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const x = pad + col * (cellW + pad);
            const y = pad + row * (cellH + pad);
            drawTile(x, y, cellW, cellH, t.name, t.color, t.stream, `p-${t.id}`, t.hideVideo);
          });
        }
      };

      renderFrame();
      transcriptCanvasTimerRef.current = window.setInterval(renderFrame, 66);
      const canvasStream = canvas.captureStream(15);
      canvasStream.getVideoTracks().forEach((t) => outTracks.push(t));
    }

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        let ctx: AudioContext;
        try {
          ctx = new AudioCtx({ sampleRate: 48000 });
        } catch {
          ctx = new AudioCtx();
        }
        transcriptAudioCtxRef.current = ctx;
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const dest = ctx.createMediaStreamDestination();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.ratio.value = 4;
        compressor.connect(dest);

        const allStreams = [localStreamRef.current, ...Object.values(remotePeersRef.current)].filter(Boolean) as MediaStream[];
        let addedAudio = false;
        for (const s of allStreams) {
          if (s.getAudioTracks().length > 0) {
            ctx.createMediaStreamSource(s).connect(compressor);
            addedAudio = true;
          }
        }
        if (addedAudio) {
          dest.stream.getAudioTracks().forEach((t) => outTracks.push(t));
        }
      }
    } catch {
      localStreamRef.current?.getAudioTracks().forEach((t) => outTracks.push(t));
    }

    if (outTracks.length === 0 && localStreamRef.current) {
      return localStreamRef.current;
    }
    return outTracks.length > 0 ? new MediaStream(outTracks) : null;
  };

  const startLiveTranscription = () => {
    setHasConsented(true);
    if (!consentListRef.current.some((c) => c.userId === currentUser.id)) {
      consentListRef.current.push({ userId: currentUser.id, name: currentUser.name, consentedAt: new Date().toISOString() });
    }
    setTranscriptionEnabled(true);
    setTranscriptionPaused(false);
    setTranscriptionBy(currentUser.name);

    // Start companion call recorder for transcription (mixes video/screen + all participants' audio; separate from existing Record button)
    const recStream = buildTranscriptMediaStream();
    if (recStream && typeof MediaRecorder !== 'undefined' && (!transcriptRecorderRef.current || transcriptRecorderRef.current.state === 'inactive')) {
      try {
        transcriptChunksRef.current = [];
        const preferredMime = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) =>
          MediaRecorder.isTypeSupported(m)
        );
        const mr = new MediaRecorder(recStream, {
          ...(preferredMime ? { mimeType: preferredMime } : {}),
          audioBitsPerSecond: 128000,
          videoBitsPerSecond: 2500000,
        });
        mr.ondataavailable = (e) => {
          if (e.data.size > 0) transcriptChunksRef.current.push(e.data);
        };
        mr.start(1000);
        transcriptRecorderRef.current = mr;
        callStartedAtRef.current = new Date().toISOString();
        setHasTranscriptRecording(true);
      } catch {
        // ignore if MediaRecorder is unsupported for current stream
      }
    }

    getSocket()?.emit('ai:transcription-consent', {
      callId: session.callId,
      meetingCode: session.meetingCode,
      consented: true,
    });
    getSocket()?.emit('ai:transcription-state', {
      callId: session.callId,
      meetingCode: session.meetingCode,
      enabled: true,
      paused: false,
      language: transcriptionLanguage,
    });
  };

  const toggleTranscriptionPause = () => {
    const nextPaused = !transcriptionPaused;
    setTranscriptionPaused(nextPaused);
    try {
      if (transcriptRecorderRef.current) {
        if (nextPaused && transcriptRecorderRef.current.state === 'recording') transcriptRecorderRef.current.pause();
        else if (!nextPaused && transcriptRecorderRef.current.state === 'paused') transcriptRecorderRef.current.resume();
      }
    } catch {}
    getSocket()?.emit('ai:transcription-state', {
      callId: session.callId,
      meetingCode: session.meetingCode,
      enabled: true,
      paused: nextPaused,
      language: transcriptionLanguage,
    });
  };

  const stopLiveTranscription = () => {
    void stopTranscriptRecorder();
    setTranscriptionEnabled(false);
    setTranscriptionPaused(false);
    setTranscriptionBy(null);
    getSocket()?.emit('ai:transcription-state', {
      callId: session.callId,
      meetingCode: session.meetingCode,
      enabled: false,
      paused: false,
      language: transcriptionLanguage,
    });
  };

  const handleConsent = (accepted: boolean) => {
    setHasConsented(accepted);
    if (accepted && !consentListRef.current.some((c) => c.userId === currentUser.id)) {
      consentListRef.current.push({ userId: currentUser.id, name: currentUser.name, consentedAt: new Date().toISOString() });
    }
    getSocket()?.emit('ai:transcription-consent', {
      callId: session.callId,
      meetingCode: session.meetingCode,
      consented: accepted,
    });
  };

  const openAiAssistant = () => {
    if (sidePanel === 'ai' && aiPanelMode === 'assistant') {
      setSidePanel('none');
      return;
    }
    setAiPanelMode('assistant');
    setAiRequestedTab('summary');
    setSidePanel('ai');
    if (segmentsRef.current.length > 0 || !aiAnalysis) {
      void refreshAiAnalysis();
    }
  };

  const openTranscriptToolbar = () => {
    if (sidePanel === 'ai' && aiPanelMode === 'transcript') {
      setSidePanel('none');
      return;
    }
    setAiPanelMode('transcript');
    setAiRequestedTab('transcript');
    setSidePanel('ai');
    if (!transcriptionEnabled) {
      startLiveTranscription();
    }
  };

  // Incoming Ring Screen
  if (session.mode === 'incoming') {
    return (
      <div className="modal-backdrop">
        <div className="modal-card" style={{ maxWidth: 380, textAlign: 'center', padding: 28 }}>
          <div style={{ margin: '0 auto 14px' }}>
            <Avatar name={session.caller?.name || 'Caller'} color={session.caller?.avatar_color} size={72} />
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--brand-primary)', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
            <PhoneIncoming size={15} /> Incoming {session.type === 'video' ? 'Video' : 'Audio'} Call
          </div>
          <h3 style={{ fontSize: 20, marginBottom: 4 }}>{session.caller?.name || session.title}</h3>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 24 }}>
            {session.caller?.title || 'Connectors Call'}
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
            <button className="btn btn-danger" onClick={handleDecline}>
              <PhoneOff size={16} /> Decline
            </button>
            <button className="btn btn-secondary" onClick={() => handleAccept(false)}>
              <Mic size={16} /> Audio
            </button>
            <button className="btn btn-primary" onClick={() => handleAccept(true)}>
              <Video size={16} /> Video
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Outgoing Ringing Screen
  if (session.mode === 'outgoing') {
    return (
      <div className="modal-backdrop">
        <div className="modal-card" style={{ maxWidth: 380, textAlign: 'center', padding: 28 }}>
          <h3 style={{ fontSize: 19, marginBottom: 6 }}>Calling {session.title}...</h3>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 24 }}>
            Waiting for participant to answer
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
            <button className="btn btn-primary" onClick={() => onUpdateSession({ ...session, mode: 'active' })}>
              Enter Call Room
            </button>
            <button className="btn btn-danger" onClick={handleEndCall}>
              <PhoneOff size={16} /> Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Active Call / Group Meeting Room
  const remoteEntries = Object.entries(remotePeers);
  const totalJoined = 1 + remoteEntries.length;
  const displayTitle =
    remoteEntries.length > 1
      ? remoteEntries
          .map(([pid]) => allUsers.find((u) => u.id === pid)?.name || 'Participant')
          .join(', ')
      : session.title;

  return (
    <div
      className={minimized ? undefined : 'modal-backdrop'}
      style={
        minimized
          ? {
              position: 'fixed',
              bottom: 20,
              right: 20,
              width: 340,
              zIndex: 95,
              pointerEvents: 'auto',
            }
          : { padding: fullscreen ? 0 : 18 }
      }
    >
      {minimized && (
        <div
          style={{
            background: '#0F172A',
            color: '#FFFFFF',
            borderRadius: 14,
            padding: '12px 14px',
            border: '1px solid rgba(255,255,255,0.16)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10B981', flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {displayTitle}
                </div>
                <div style={{ fontSize: 11.5, color: '#94A3B8' }}>
                  {formatDuration(elapsed)} • {totalJoined} in call {screenSharing ? '• Sharing' : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', padding: '5px 8px' }}
              onClick={() => setMinimized(false)}
              title="Expand call window"
            >
              <Maximize2 size={14} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: micMuted ? '#EF4444' : 'rgba(255,255,255,0.12)', color: '#fff' }}
              onClick={toggleMic}
            >
              {micMuted ? <MicOff size={14} /> : <Mic size={14} />}
              {micMuted ? 'Unmute' : 'Mute'}
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={handleEndCall}>
              <PhoneOff size={14} /> Leave
            </button>
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: '100%',
          maxWidth: fullscreen ? '100%' : 1180,
          maxHeight: fullscreen ? '100%' : '90vh',
          background: '#0B1120',
          color: '#FFFFFF',
          borderRadius: fullscreen ? 0 : 18,
          display: minimized ? 'none' : 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid rgba(255,255,255,0.1)',
          position: 'relative',
        }}
      >
        {/* Top Call Bar */}
        <div style={{ padding: '12px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#10B981' }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{displayTitle}</div>
              <div style={{ fontSize: 12, color: '#94A3B8', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span>{formatDuration(elapsed)}</span>
                <span>•</span>
                <span style={{ color: remoteEntries.length > 0 ? '#34D399' : '#FBBF24', fontWeight: 600 }}>
                  {totalJoined === 1 ? '1 joined (Waiting for others...)' : `${totalJoined} joined in call`}
                </span>
                {session.meetingCode ? <span>• Code: {session.meetingCode}</span> : null}
                {recording ? <span>• ● Recording</span> : null}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
              onClick={() => setMinimized(true)}
              title="Minimize call so you can view other chats"
            >
              <ChevronDown size={15} /> Minimize
            </button>
            <button
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
              onClick={() => setViewMode((v) => (v === 'gallery' ? 'speaker' : 'gallery'))}
            >
              {viewMode === 'gallery' ? <UserIcon size={14} /> : <LayoutGrid size={14} />}
              {viewMode === 'gallery' ? 'Speaker View' : 'Gallery View'}
            </button>
            <button
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
              onClick={() => setFullscreen((f) => !f)}
            >
              {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            </button>
          </div>
        </div>

        {/* Teams-style Recording Banner */}
        {(recording || recordingBy) && (
          <div
            style={{
              padding: '7px 20px',
              background: 'rgba(239, 68, 68, 0.16)',
              borderBottom: '1px solid rgba(239, 68, 68, 0.35)',
              color: '#FCA5A5',
              fontSize: 12.5,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <CircleDot size={14} color="#EF4444" />
            <span>
              Recording in progress — started by {recordingBy || currentUser.name}. It will be saved to Files &amp; Chat when stopped.
            </span>
          </div>
        )}

        {/* Visible Transcription & Privacy Notification Banner */}
        {transcriptionEnabled && (
          <div
            style={{
              padding: '7px 20px',
              background: transcriptionPaused ? 'rgba(245, 158, 11, 0.14)' : 'rgba(16, 185, 129, 0.14)',
              borderBottom: '1px solid rgba(255,255,255,0.1)',
              color: transcriptionPaused ? '#FDE68A' : '#A7F3D0',
              fontSize: 12.5,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={14} />
              <span>
                {transcriptionPaused
                  ? 'Live transcription paused'
                  : `Live transcription active — started by ${transcriptionBy || currentUser.name}`}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {hasConsented === null && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: '#10B981', color: '#fff', fontSize: 11.5, padding: '3px 9px' }}
                    onClick={() => handleConsent(true)}
                  >
                    Allow My Audio
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', fontSize: 11.5, padding: '3px 9px' }}
                    onClick={() => handleConsent(false)}
                  >
                    Decline
                  </button>
                </>
              )}
              {sidePanel !== 'ai' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#2B6CB0', color: '#fff', fontSize: 11.5, padding: '3px 9px' }}
                  onClick={() => setSidePanel('ai')}
                >
                  Open AI Assistant
                </button>
              )}
            </div>
          </div>
        )}

        {/* Floating Reactions */}
        <div style={{ position: 'absolute', bottom: 88, left: 28, display: 'flex', flexDirection: 'column', gap: 6, zIndex: 30, pointerEvents: 'none' }}>
          {reactions.map((r) => (
            <div key={r.id} style={{ background: 'rgba(15,23,42,0.8)', padding: '5px 11px', borderRadius: 999, fontSize: 14 }}>
              {r.emoji} {r.name}
            </div>
          ))}
        </div>

        {/* Main Video Stage + Optional Side Panel */}
        <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
          <div
            style={{
              flex: 1,
              padding: 18,
              display: 'grid',
              gridTemplateColumns:
                expandedTileId || viewMode === 'speaker' || remoteEntries.length === 0
                  ? '1fr'
                  : 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: 14,
              alignItems: 'center',
              justifyItems: 'center',
              overflowY: 'auto',
            }}
          >
            {/* Local Video Tile */}
            {(!expandedTileId || expandedTileId === 'local') && (
            <div
              style={{
                width: '100%',
                height: '100%',
                minHeight: expandedTileId === 'local' ? 420 : 240,
                maxHeight: expandedTileId === 'local' ? '100%' : 460,
                background: '#1E293B',
                borderRadius: 14,
                overflow: 'hidden',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setExpandedTileId((cur) => (cur === 'local' ? null : 'local'))}
                title={expandedTileId === 'local' ? 'Restore grid view' : 'Expand screen'}
                style={{
                  position: 'absolute',
                  top: 10,
                  right: 10,
                  zIndex: 5,
                  background: 'rgba(15, 23, 42, 0.72)',
                  color: '#fff',
                  padding: '6px 8px',
                }}
              >
                {expandedTileId === 'local' ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              </button>
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: expandedTileId === 'local' || screenSharing ? 'contain' : 'cover',
                  display: camOff && !screenSharing ? 'none' : 'block',
                }}
              />
              {camOff && !screenSharing && <Avatar name={currentUser.name} color={currentUser.avatar_color} size={76} />}
              <div
                style={{
                  position: 'absolute',
                  bottom: 10,
                  left: 12,
                  background: 'rgba(0,0,0,0.6)',
                  padding: '4px 10px',
                  borderRadius: 6,
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                {currentUser.name} (You) {micMuted ? '• Muted' : ''}
              </div>
            </div>
            )}

            {/* Remote Peer Video / Audio Tiles */}
            {remoteEntries
              .filter(([uid]) => !expandedTileId || expandedTileId === uid)
              .map(([uid, stream]) => {
              const peerUser = allUsers.find((u) => u.id === uid);
              const hasRemoteVideo = stream.getVideoTracks().some((t) => t.enabled && t.readyState === 'live');
              const isExpanded = expandedTileId === uid;
              return (
                <div
                  key={uid}
                  style={{
                    width: '100%',
                    height: '100%',
                    minHeight: isExpanded ? 420 : 240,
                    maxHeight: isExpanded ? '100%' : 460,
                    background: '#1E293B',
                    borderRadius: 14,
                    overflow: 'hidden',
                    position: 'relative',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setExpandedTileId((cur) => (cur === uid ? null : uid))}
                    title={isExpanded ? 'Restore grid view' : 'Expand screen'}
                    style={{
                      position: 'absolute',
                      top: 10,
                      right: 10,
                      zIndex: 5,
                      background: 'rgba(15, 23, 42, 0.72)',
                      color: '#fff',
                      padding: '6px 8px',
                    }}
                  >
                    {isExpanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                  </button>
                  <video
                    autoPlay
                    playsInline
                    muted={speakerMuted}
                    ref={(el) => {
                      if (el) {
                        if (el.srcObject !== stream) el.srcObject = stream;
                        el.play().catch(() => {});
                      }
                    }}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: isExpanded ? 'contain' : 'cover',
                      display: hasRemoteVideo ? 'block' : 'none',
                    }}
                  />
                  {!hasRemoteVideo && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                      <Avatar name={peerUser?.name || 'Participant'} color={peerUser?.avatar_color} size={76} />
                      <span style={{ fontSize: 12, color: '#34D399', fontWeight: 600 }}>
                        {speakerMuted ? 'Speaker muted' : 'Audio connected'}
                      </span>
                    </div>
                  )}
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 10,
                      left: 12,
                      background: 'rgba(0,0,0,0.6)',
                      padding: '4px 10px',
                      borderRadius: 6,
                      fontSize: 12.5,
                      fontWeight: 600,
                    }}
                  >
                    {peerUser?.name || 'Participant'}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Side Panel: Chat / Participants / AI Assistant */}
          {sidePanel !== 'none' && (
            <div style={{ width: sidePanel === 'ai' ? 370 : 310, maxWidth: '92vw', background: '#111827', borderLeft: '1px solid rgba(255,255,255,0.1)', display: 'flex', flexDirection: 'column', padding: 14, minHeight: 0 }}>
              <h4 style={{ fontSize: 14.5, marginBottom: 12, textTransform: 'capitalize', display: 'flex', alignItems: 'center', gap: 6 }}>
                {sidePanel === 'ai' ? (
                  <>
                    <Sparkles size={15} color="#93C5FD" /> {aiPanelMode === 'transcript' ? 'Live Transcript' : 'AI Assistant'}
                  </>
                ) : (
                  `Meeting ${sidePanel}`
                )}
              </h4>

              {sidePanel === 'chat' && (
                <>
                  <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {chatMsgs.map((m) => (
                      <div key={m.id} style={{ background: 'rgba(255,255,255,0.06)', padding: '8px 10px', borderRadius: 8, fontSize: 13 }}>
                        <div style={{ fontWeight: 700, fontSize: 12, color: '#67E8F9' }}>{m.sender.name}</div>
                        <div>{m.text}</div>
                        {m.fileUrl && (
                          <video
                            controls
                            src={m.fileUrl}
                            style={{ width: '100%', borderRadius: 6, marginTop: 6, maxHeight: 150 }}
                          />
                        )}
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!chatInput.trim()) return;
                      getSocket()?.emit('meeting:chat', {
                        meetingCode: session.meetingCode || session.callId,
                        text: chatInput,
                      });
                      setChatInput('');
                    }}
                    style={{ display: 'flex', gap: 6, marginTop: 10 }}
                  >
                    <input
                      className="input"
                      placeholder="Send message..."
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      style={{ background: '#1E293B', borderColor: '#334155', color: '#fff' }}
                    />
                    <button type="submit" className="btn btn-primary btn-sm">
                      <Send size={14} />
                    </button>
                  </form>
                </>
              )}

              {sidePanel === 'participants' && (
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
                    <Avatar name={currentUser.name} color={currentUser.avatar_color} size={30} />
                    <span>{currentUser.name} (Host)</span>
                  </div>
                  {remoteEntries.map(([uid]) => {
                    const u = allUsers.find((x) => x.id === uid);
                    return (
                      <div key={uid} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13.5 }}>
                        <span>{u?.name || uid}</span>
                        <button
                          className="btn btn-sm"
                          style={{ background: 'rgba(255,255,255,0.1)', color: '#fff' }}
                          onClick={() => getSocket()?.emit('meeting:mute-participant', { meetingCode: session.meetingCode || session.callId, targetUserId: uid })}
                        >
                          Mute
                        </button>
                      </div>
                    );
                  })}

                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 10, marginTop: 4, display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minHeight: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <UserPlus size={13} /> Add people to call
                    </div>
                    <input
                      className="input"
                      placeholder="Search people..."
                      value={inviteSearch}
                      onChange={(e) => setInviteSearch(e.target.value)}
                      style={{ background: '#1E293B', borderColor: '#334155', color: '#fff', padding: '6px 10px', fontSize: 12.5 }}
                    />
                    <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {allUsers
                        .filter(
                          (u) =>
                            u.id !== currentUser.id &&
                            !remotePeers[u.id] &&
                            (u.name.toLowerCase().includes(inviteSearch.toLowerCase()) ||
                              u.email.toLowerCase().includes(inviteSearch.toLowerCase()))
                        )
                        .map((u) => {
                          const isInvited = invitedIds.includes(u.id);
                          return (
                            <div key={u.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                                <Avatar name={u.name} color={u.avatar_color} size={26} />
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name}</span>
                              </div>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isInvited}
                                style={{
                                  background: isInvited ? 'rgba(16,185,129,0.2)' : '#2B6CB0',
                                  color: '#fff',
                                  padding: '4px 8px',
                                  fontSize: 11.5,
                                }}
                                onClick={() => {
                                  getSocket()?.emit('call:invite', {
                                    callId: session.callId,
                                    targetUserId: u.id,
                                    type: session.type,
                                    isGroup: true,
                                  });
                                  setInvitedIds((prev) => [...prev, u.id]);
                                }}
                              >
                                {isInvited ? <><Check size={12} /> Ringing...</> : 'Add'}
                              </button>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                </div>
              )}

              {sidePanel === 'ai' && (
                <MeetingAiPanel
                  title={displayTitle}
                  currentUser={currentUser}
                  participants={Object.keys(remotePeers)
                    .map((id) => allUsers.find((u) => u.id === id))
                    .filter((u): u is User => Boolean(u))}
                  segments={transcriptSegments}
                  transcriptionEnabled={transcriptionEnabled}
                  transcriptionPaused={transcriptionPaused}
                  transcriptionLanguage={transcriptionLanguage}
                  startedByName={transcriptionBy}
                  hasConsented={hasConsented}
                  speechSupported={speechSupported}
                  speechStatus={speechStatus}
                  interimText={interimText}
                  autoDownloadOnEnd={autoDownloadOnEnd}
                  hasRecording={hasTranscriptRecording}
                  onToggleAutoDownload={() => setAutoDownloadOnEnd((v) => !v)}
                  onDownloadRecordingAndTranscript={() => void downloadTranscriptAndRecording()}
                  onAddManualSegment={(txt) => emitAndAppendSegment(txt)}
                  onStartTranscription={startLiveTranscription}
                  onTogglePause={toggleTranscriptionPause}
                  onStopTranscription={stopLiveTranscription}
                  onChangeLanguage={(lang) => {
                    setTranscriptionLanguage(lang);
                    if (transcriptionEnabled) {
                      getSocket()?.emit('ai:transcription-state', {
                        callId: session.callId,
                        meetingCode: session.meetingCode,
                        enabled: true,
                        paused: transcriptionPaused,
                        language: lang,
                      });
                    }
                  }}
                  onConsent={handleConsent}
                  analysis={aiAnalysis}
                  analyzing={aiAnalyzing}
                  panelMode={aiPanelMode}
                  requestedTab={aiRequestedTab}
                  onRefreshAnalysis={refreshAiAnalysis}
                  onUpdateActionItems={(items: MeetingActionItem[]) =>
                    setAiAnalysis((prev) => (prev ? { ...prev, actionItems: items } : prev))
                  }
                />
              )}
            </div>
          )}
        </div>

        {/* Bottom Controls Bar */}
        <div style={{ position: 'relative', borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          {showReactionsMenu && (
            <div
              style={{
                position: 'absolute',
                bottom: 'calc(100% + 10px)',
                left: '50%',
                transform: 'translateX(-50%)',
                background: '#1E293B',
                border: '1px solid rgba(255,255,255,0.16)',
                borderRadius: 999,
                padding: '6px 10px',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
                zIndex: 60,
              }}
            >
              {['👍', '❤️', '🎉', '👏', '😂'].map((em) => (
                <button
                  key={em}
                  type="button"
                  className="btn btn-sm"
                  style={{ background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: 18, padding: '4px 8px', borderRadius: 999 }}
                  onClick={() => {
                    getSocket()?.emit('meeting:reaction', {
                      meetingCode: session.meetingCode || session.callId,
                      emoji: em,
                    });
                    setShowReactionsMenu(false);
                  }}
                >
                  {em}
                </button>
              ))}
            </div>
          )}
          <div
            style={{
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              flexWrap: 'nowrap',
              overflowX: 'auto',
            }}
          >
            <button
              className="btn"
              style={{ background: micMuted ? '#EF4444' : 'rgba(255,255,255,0.12)', color: '#fff', padding: '8px 11px', fontSize: 13, whiteSpace: 'nowrap', flexShrink: 0 }}
              onClick={toggleMic}
              title={micMuted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {micMuted ? <MicOff size={16} /> : <Mic size={16} />}
              {micMuted ? 'Unmute' : 'Mute'}
            </button>

            <button
              className="btn"
              style={{ background: camOff ? '#EF4444' : 'rgba(255,255,255,0.12)', color: '#fff', padding: '8px 11px', fontSize: 13, whiteSpace: 'nowrap', flexShrink: 0 }}
              onClick={toggleCam}
              title={camOff ? 'Start Video' : 'Stop Video'}
            >
              {camOff ? <VideoOff size={16} /> : <Video size={16} />}
              {camOff ? 'Video' : 'Stop Video'}
            </button>

            <button
              className="btn"
              style={{ background: screenSharing ? '#06B6D4' : 'rgba(255,255,255,0.12)', color: '#fff', padding: '8px 11px', fontSize: 13, whiteSpace: 'nowrap', flexShrink: 0 }}
              onClick={toggleScreenShare}
              title={screenSharing ? 'Stop sharing screen' : 'Share Screen'}
            >
              <MonitorUp size={16} /> {screenSharing ? 'Stop Share' : 'Share'}
            </button>

            <button
              className="btn"
              style={{ background: speakerMuted ? '#F59E0B' : 'rgba(255,255,255,0.12)', color: '#fff', padding: '8px 10px', flexShrink: 0 }}
              onClick={() => setSpeakerMuted((s) => !s)}
              title={speakerMuted ? 'Unmute speaker' : 'Mute speaker'}
            >
              {speakerMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>

            <button
              className="btn"
              style={{ background: recording ? '#EF4444' : 'rgba(255,255,255,0.12)', color: '#fff', padding: '8px 11px', fontSize: 13, whiteSpace: 'nowrap', flexShrink: 0 }}
              onClick={toggleRecording}
              title={recording ? 'Stop Recording' : 'Record Call'}
            >
              <CircleDot size={16} /> {recording ? 'Stop Rec' : 'Record'}
            </button>

            <button
              className="btn"
              style={{ background: showReactionsMenu ? '#2B6CB0' : 'rgba(255,255,255,0.12)', color: '#fff', padding: '8px 10px', flexShrink: 0 }}
              onClick={() => setShowReactionsMenu((v) => !v)}
              title="Send reaction"
            >
              <Smile size={16} />
            </button>

            <button
              className="btn"
              style={{ background: sidePanel === 'chat' ? '#2B6CB0' : 'rgba(255,255,255,0.12)', color: '#fff', padding: '8px 10px', flexShrink: 0 }}
              onClick={() => setSidePanel((p) => (p === 'chat' ? 'none' : 'chat'))}
              title="Meeting Chat"
            >
              <MessageSquare size={16} />
            </button>

            <button
              className="btn"
              style={{ background: sidePanel === 'participants' ? '#2B6CB0' : 'rgba(255,255,255,0.12)', color: '#fff', padding: '8px 10px', flexShrink: 0 }}
              onClick={() => setSidePanel((p) => (p === 'participants' ? 'none' : 'participants'))}
              title="Participants"
            >
              <Users size={16} />
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>{totalJoined}</span>
            </button>

            <button
              className="btn"
              style={{
                background: transcriptionEnabled && !transcriptionPaused ? '#10B981' : sidePanel === 'ai' && aiPanelMode === 'transcript' ? '#2B6CB0' : 'rgba(255,255,255,0.12)',
                color: '#fff',
                padding: '8px 11px',
                fontSize: 13,
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
              onClick={openTranscriptToolbar}
              title="Live Transcript (starts/shows real-time captions & transcript)"
            >
              <FileText size={16} /> Transcript
            </button>

            <button
              className="btn"
              style={{ background: sidePanel === 'ai' && aiPanelMode === 'assistant' ? '#2B6CB0' : 'rgba(255,255,255,0.12)', color: '#fff', padding: '8px 11px', fontSize: 13, whiteSpace: 'nowrap', flexShrink: 0 }}
              onClick={openAiAssistant}
              title="AI Meeting Assistant (Summary, Action Items, Decisions & Ask AI)"
            >
              <Sparkles size={16} /> AI Assistant
            </button>

            <button
              className="btn btn-danger"
              style={{ padding: '8px 13px', fontSize: 13, whiteSpace: 'nowrap', flexShrink: 0 }}
              onClick={handleEndCall}
            >
              <PhoneOff size={16} /> Leave
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
