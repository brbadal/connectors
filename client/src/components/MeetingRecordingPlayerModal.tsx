import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Download,
  Search,
  ChevronUp,
  ChevronDown,
  Edit3,
  Check,
  X,
  Clock,
  Calendar,
  Users,
  Video,
  Mic,
  AlertCircle,
  RefreshCw,
  Loader2,
  FileText,
  Sparkles,
  Share2,
} from 'lucide-react';
import { api } from '../services/api';
import { Avatar } from './Avatar';
import {
  exportTranscriptTxt,
  exportTranscriptDocx,
  exportTranscriptPdf,
  exportTranscriptVtt,
  exportTranscriptSrt,
  exportInteractiveMeetingPackage,
  exportVideoWithTranscriptWebm,
} from '../utils/transcriptExport';

export interface PostMeetingProcessingState {
  title: string;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  participants: Array<{ id: string; name: string }>;
  uploadProgress?: number;
  hasRecording?: boolean;
  error?: string;
}

interface ParticipantInfo {
  id: string;
  name: string;
  avatar_url?: string;
  avatar_color?: string;
}

interface TranscriptEntry {
  id: string;
  speakerId: string;
  speakerName: string;
  text: string;
  language?: string;
  timestampMs: number;
  isEdited?: boolean;
}

interface Props {
  recordId: string | null;
  processingState?: PostMeetingProcessingState | null;
  onClose: () => void;
  onRecordUpdated?: () => void;
}

const SPEAKER_COLORS = ['#2B6CB0', '#0D9488', '#7C3AED', '#D97706', '#DB2777', '#059669'];
const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

const formatPlaybackSec = (sec: number): string => {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

const formatDurationLabel = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
};

const formatTime12 = (isoOrMs: string | number, withSec = false) =>
  new Date(isoOrMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    ...(withSec ? { second: '2-digit' } : {}),
    hour12: true,
  });

const formatDateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString([], {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

export const MeetingRecordingPlayerModal: React.FC<Props> = ({
  recordId,
  processingState,
  onClose,
  onRecordUpdated,
}) => {
  const [loading, setLoading] = useState(Boolean(recordId));
  const [error, setError] = useState<string | null>(null);
  const [record, setRecord] = useState<any | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [activeTab, setActiveTab] = useState<'transcript' | 'summary'>('transcript');

  // Video player state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerWrapRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [videoError, setVideoError] = useState(false);

  // Sync & search state
  const [activeSegId, setActiveSegId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [matchCursor, setMatchCursor] = useState(0);
  const segRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Editing state
  const [editingSegId, setEditingSegId] = useState<string | null>(null);
  const [editSpeakerDraft, setEditSpeakerDraft] = useState('');
  const [editTextDraft, setEditTextDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Download & retry state
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [downloadingRec, setDownloadingRec] = useState(false);
  const [downloadingPkg, setDownloadingPkg] = useState(false);
  const [renderingWebmPct, setRenderingWebmPct] = useState<number | null>(null);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [retryingTranscript, setRetryingTranscript] = useState(false);
  const [retryMsg, setRetryMsg] = useState<string | null>(null);

  const loadDetail = async (id: string) => {
    setLoading(true);
    setError(null);
    setVideoError(false);
    try {
      const res = await api.getMeetingHistoryDetail(id);
      setRecord(res.record);
      setTranscript(res.transcript || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load meeting recording and transcript');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (recordId) {
      void loadDetail(recordId);
    }
  }, [recordId]);

  const meetingStartMs = useMemo(() => {
    if (!record?.started_at) return transcript[0]?.timestampMs || 0;
    return new Date(record.started_at).getTime();
  }, [record?.started_at, transcript]);

  const getOffsetSec = (timestampMs: number) => {
    const raw = (timestampMs - meetingStartMs) / 1000;
    return Math.max(0, raw);
  };

  // Speaker color mapping
  const speakerColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    let idx = 0;
    for (const seg of transcript) {
      const key = seg.speakerId || seg.speakerName || 'Speaker';
      if (!map[key]) {
        map[key] = SPEAKER_COLORS[idx % SPEAKER_COLORS.length];
        idx++;
      }
    }
    return map;
  }, [transcript]);

  // Search matches
  const matchingIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return transcript
      .filter((t) => t.text.toLowerCase().includes(q) || t.speakerName.toLowerCase().includes(q))
      .map((t) => t.id);
  }, [transcript, searchQuery]);

  useEffect(() => {
    setMatchCursor(0);
  }, [searchQuery]);

  // Two-way sync: Video timeupdate -> active transcript entry
  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    const t = v.currentTime;
    setCurrentTime(t);

    if (transcript.length === 0) return;
    let foundId: string | null = null;
    for (let i = 0; i < transcript.length; i++) {
      const segStart = getOffsetSec(transcript[i].timestampMs);
      const nextStart = i + 1 < transcript.length ? getOffsetSec(transcript[i + 1].timestampMs) : Number.POSITIVE_INFINITY;
      if (t >= segStart && t < nextStart) {
        foundId = transcript[i].id;
        break;
      }
    }
    if (!foundId && t < getOffsetSec(transcript[0].timestampMs)) {
      foundId = transcript[0].id;
    }
    if (foundId && foundId !== activeSegId) {
      setActiveSegId(foundId);
    }
  };

  // Smooth scroll only when active segment changes
  useEffect(() => {
    if (!activeSegId) return;
    const el = segRefs.current[activeSegId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeSegId]);

  const seekToSegment = (seg: TranscriptEntry) => {
    const offset = getOffsetSec(seg.timestampMs);
    setActiveSegId(seg.id);
    const v = videoRef.current;
    if (v) {
      v.currentTime = offset;
      void v.play().then(() => setPlaying(true)).catch(() => {});
    }
  };

  const jumpToSearchResult = (nextIdx: number) => {
    if (matchingIds.length === 0) return;
    const wrapped = (nextIdx + matchingIds.length) % matchingIds.length;
    setMatchCursor(wrapped);
    const targetId = matchingIds[wrapped];
    const seg = transcript.find((t) => t.id === targetId);
    if (seg) {
      setActiveSegId(seg.id);
      segRefs.current[seg.id]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const v = videoRef.current;
      if (v) {
        v.currentTime = getOffsetSec(seg.timestampMs);
      }
    }
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackRate(speed);
    if (videoRef.current) videoRef.current.playbackRate = speed;
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    setMuted(val === 0);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
  };

  const toggleFullscreen = () => {
    const el = playerWrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen?.();
    }
  };

  const handleDownloadRecording = async () => {
    if (!record?.id || !record?.recording_url) return;
    setDownloadingRec(true);
    setShowDownloadMenu(false);
    try {
      const url = api.getMeetingRecordingStreamUrl(record.id, true);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(record.title || 'meeting').replace(/[^a-z0-9-_]+/gi, '_')}_recording.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setTimeout(() => setDownloadingRec(false), 1200);
    }
  };

  const handleDownloadPackage = async () => {
    if (!record) return;
    setDownloadingPkg(true);
    setShowDownloadMenu(false);
    try {
      await exportInteractiveMeetingPackage(
        {
          title: record.title || 'Connectors Meeting',
          startedAt: record.started_at,
          durationSeconds: Number(record.duration_seconds || 0),
          participants: (record.participants || []) as Array<{ name: string }>,
          overview: record.overview,
          discussionPoints: record.discussion_points,
        },
        hasRecording ? streamUrl : null,
        isAudioOnly,
        String(record.recording_mime || 'video/webm'),
        transcript
      );
    } finally {
      setDownloadingPkg(false);
    }
  };

  const handleShareInConnectors = async () => {
    if (!record?.id) return;
    try {
      const res = await api.shareMeetingSummary(record.id);
      const shareUrl = `${window.location.origin}/?meetingRecord=${encodeURIComponent(record.id)}`;
      try {
        await navigator.clipboard?.writeText(shareUrl);
        setShareMsg(`Shared with ${res.sharedWith} participant(s) & link copied!`);
      } catch {
        setShareMsg(`Shared with ${res.sharedWith} participant(s) in Connectors`);
      }
      setTimeout(() => setShareMsg(null), 4000);
    } catch {
      setShareMsg('Could not share summary');
    }
  };

  const handleDownloadVideoWithTranscript = async () => {
    if (!record || !hasRecording) return;
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setPlaying(false);
    }
    setRenderingWebmPct(0);
    setShowDownloadMenu(false);
    try {
      await exportVideoWithTranscriptWebm(
        {
          title: record.title || 'Connectors Meeting',
          startedAt: record.started_at,
          durationSeconds: Number(record.duration_seconds || 0),
          participants: (record.participants || []) as Array<{ name: string }>,
        },
        streamUrl,
        transcript,
        (pct) => setRenderingWebmPct(pct)
      );
    } finally {
      setRenderingWebmPct(null);
    }
  };

  const handleExportTranscript = (fmt: 'txt' | 'docx' | 'pdf' | 'vtt' | 'srt') => {
    if (!record) return;
    setShowDownloadMenu(false);
    const meta = {
      title: record.title || 'Connectors Meeting',
      startedAt: record.started_at,
      durationSeconds: Number(record.duration_seconds || 0),
      participants: (record.participants || []) as Array<{ name: string }>,
    };
    if (fmt === 'txt') exportTranscriptTxt(meta, transcript);
    else if (fmt === 'docx') exportTranscriptDocx(meta, transcript);
    else if (fmt === 'pdf') exportTranscriptPdf(meta, transcript);
    else if (fmt === 'vtt') exportTranscriptVtt(meta, transcript);
    else if (fmt === 'srt') exportTranscriptSrt(meta, transcript);
  };

  const saveSegmentEdit = async (segId: string) => {
    if (!record?.id) return;
    setSavingEdit(true);
    try {
      await api.updateMeetingTranscript(record.id, [
        { id: segId, speakerName: editSpeakerDraft.trim(), text: editTextDraft.trim() },
      ]);
      setTranscript((prev) =>
        prev.map((s) =>
          s.id === segId
            ? {
                ...s,
                speakerName: editSpeakerDraft.trim() || s.speakerName,
                text: editTextDraft.trim() || s.text,
                isEdited: true,
              }
            : s
        )
      );
      setRecord((prev: any) => (prev ? { ...prev, transcript_edited: true } : prev));
      setEditingSegId(null);
      onRecordUpdated?.();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRetryTranscript = async () => {
    if (!record?.id) return;
    setRetryingTranscript(true);
    setRetryMsg(null);
    try {
      const res = await api.retryMeetingTranscript(record.id);
      if (res.ok) {
        await loadDetail(record.id);
        onRecordUpdated?.();
      } else {
        setRetryMsg(res.error || 'Could not retry transcription');
      }
    } catch (err: any) {
      setRetryMsg(err?.message || 'Retry transcription failed');
    } finally {
      setRetryingTranscript(false);
    }
  };

  const renderHighlightedText = (text: string) => {
    const q = searchQuery.trim();
    if (!q) return text;
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map((part, i) =>
      part.toLowerCase() === q.toLowerCase() ? (
        <mark key={i} style={{ background: '#FDE047', color: '#0F172A', borderRadius: 3, padding: '0 2px' }}>
          {part}
        </mark>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    );
  };

  const isProcessingMode = !recordId && Boolean(processingState);
  const participantsList: ParticipantInfo[] = record?.participants || processingState?.participants || [];
  const hasRecording = Boolean(record?.recording_url && record?.recording_status === 'ready');
  const isAudioOnly = String(record?.recording_mime || '').startsWith('audio/');
  const streamUrl = record?.id && hasRecording ? api.getMeetingRecordingStreamUrl(record.id, false) : '';

  return (
    <div className="modal-backdrop" onClick={onClose} style={{ zIndex: 1200 }}>
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(1180px, 96vw)',
          height: 'min(90vh, 840px)',
          maxWidth: 'none',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          padding: 0,
        }}
      >
        {/* Top Meeting Summary Header */}
        <div
          style={{
            padding: '14px 20px',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'var(--bg-surface)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>
                {record?.title || processingState?.title || 'Meeting Recording & Transcript'}
              </h2>
              {record?.transcript_edited && (
                <span className="badge" style={{ background: 'var(--brand-soft)', color: 'var(--brand-primary)', fontSize: 11 }}>
                  Transcript Edited
                </span>
              )}
              {record?.recording_status === 'processing' && (
                <span className="badge" style={{ fontSize: 11 }}>Recording Processing...</span>
              )}
              {record?.recording_status === 'failed' && (
                <span className="badge" style={{ background: 'rgba(239,68,68,0.12)', color: '#EF4444', fontSize: 11 }}>
                  Recording Failed
                </span>
              )}
            </div>

            {(record || processingState) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Calendar size={13} />
                  {formatDateLabel((record || processingState)!.started_at || (record || processingState)!.startedAt)}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Clock size={13} />
                  {formatTime12((record || processingState)!.started_at || (record || processingState)!.startedAt)}
                  {((record || processingState)!.ended_at || (record || processingState)!.endedAt)
                    ? ` – ${formatTime12((record || processingState)!.ended_at || (record || processingState)!.endedAt)}`
                    : ''}
                  {' • '}
                  {formatDurationLabel(Number((record || processingState)!.duration_seconds ?? (record || processingState)!.durationSeconds ?? 0))}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Users size={13} />
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                    {participantsList.slice(0, 6).map((p, idx) => (
                      <span key={p.id || idx} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Avatar name={p.name} avatarUrl={p.avatar_url} color={p.avatar_color} size={20} />
                        <span>{p.name}</span>
                      </span>
                    ))}
                    {participantsList.length > 6 && <span>+{participantsList.length - 6} more</span>}
                  </span>
                </span>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}>
            {record && (
              <>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleShareInConnectors} title="Notify meeting participants in Connectors">
                  <Share2 size={14} /> Share
                </button>
                <div style={{ position: 'relative' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setShowDownloadMenu((v) => !v)}
                    disabled={downloadingRec || downloadingPkg || renderingWebmPct !== null}
                  >
                    {downloadingRec || downloadingPkg || renderingWebmPct !== null ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
                    {renderingWebmPct !== null
                      ? `Rendering ${renderingWebmPct}%`
                      : downloadingPkg
                        ? 'Packaging...'
                        : downloadingRec
                          ? 'Downloading...'
                          : 'Download'}
                  </button>
                  {showDownloadMenu && (
                    <div
                      className="card"
                      style={{
                        position: 'absolute',
                        right: 0,
                        top: 'calc(100% + 6px)',
                        minWidth: 270,
                        padding: 6,
                        zIndex: 80,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                        boxShadow: '0 10px 28px rgba(15,23,42,0.18)',
                      }}
                    >
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ justifyContent: 'flex-start', width: '100%', fontWeight: 700, color: 'var(--brand-primary)' }}
                        onClick={handleDownloadPackage}
                      >
                        <Sparkles size={14} /> Interactive Player (Video + Transcript .html)
                      </button>
                      {hasRecording && (
                        <>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ justifyContent: 'flex-start', width: '100%', fontWeight: 600 }}
                            onClick={handleDownloadVideoWithTranscript}
                          >
                            <Video size={14} /> Video + Side-by-Side Transcript (.webm)
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ justifyContent: 'flex-start', width: '100%' }}
                            onClick={handleDownloadRecording}
                          >
                            <Video size={14} /> Recording Only
                          </button>
                          <div style={{ height: 1, background: 'var(--border-subtle)', margin: '4px 0' }} />
                        </>
                      )}
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', padding: '4px 8px' }}>
                        Download Transcript
                      </div>
                      {(['txt', 'docx', 'pdf', 'vtt', 'srt'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ justifyContent: 'flex-start', width: '100%' }}
                          disabled={transcript.length === 0}
                          onClick={() => handleExportTranscript(fmt)}
                        >
                          <FileText size={14} /> {fmt.toUpperCase()} Format
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
            <button type="button" className="btn-icon" onClick={onClose} title="Close">
              <X size={18} />
            </button>
          </div>
        </div>
        {shareMsg && (
          <div style={{ padding: '6px 20px', background: 'var(--brand-soft)', color: 'var(--brand-primary)', fontSize: 12.5, fontWeight: 600 }}>
            {shareMsg}
          </div>
        )}

        {/* Body */}
        {isProcessingMode ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 32, textAlign: 'center' }}>
            {processingState?.error ? (
              <>
                <AlertCircle size={40} color="#EF4444" />
                <h3 style={{ margin: 0 }}>Meeting Finalization Issue</h3>
                <p style={{ color: 'var(--text-secondary)', maxWidth: 420, margin: 0 }}>{processingState.error}</p>
              </>
            ) : (
              <>
                <Loader2 size={38} color="var(--brand-primary)" style={{ animation: 'spin 1s linear infinite' }} />
                <h3 style={{ margin: 0 }}>Finalizing Meeting Recording &amp; Transcript...</h3>
                <p style={{ color: 'var(--text-secondary)', maxWidth: 440, margin: 0, fontSize: 13.5 }}>
                  Generating your AI summary, encrypting transcript timestamps, and preparing playback. Please wait until processing completes.
                </p>
                {typeof processingState?.uploadProgress === 'number' && processingState.hasRecording && (
                  <div style={{ width: 'min(360px, 85%)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ height: 8, borderRadius: 999, background: 'var(--bg-subtle)', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${processingState.uploadProgress}%`,
                          height: '100%',
                          background: 'var(--brand-primary)',
                          transition: 'width 0.2s ease',
                        }}
                      />
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Uploading recording: {processingState.uploadProgress}%</span>
                  </div>
                )}
              </>
            )}
          </div>
        ) : loading ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, color: 'var(--text-muted)' }}>
            <Loader2 size={22} style={{ animation: 'spin 1s linear infinite' }} /> Loading meeting recording &amp; transcript...
          </div>
        ) : error ? (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 }}>
            <AlertCircle size={32} color="#EF4444" />
            <div style={{ color: 'var(--text-secondary)' }}>{error}</div>
          </div>
        ) : (
          <div
            className="meeting-playback-split"
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'row',
              flexWrap: 'wrap',
              overflow: 'hidden',
            }}
          >
            {/* Left Side: Video / Audio Recording Player (~65% desktop) */}
            <div
              ref={playerWrapRef}
              style={{
                flex: '1 1 560px',
                minWidth: 0,
                background: '#0F172A',
                color: '#F8FAFC',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                position: 'relative',
                minHeight: 280,
              }}
            >
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', minHeight: 0, overflow: 'hidden' }}>
                {hasRecording && !videoError ? (
                  <>
                    <video
                      ref={videoRef}
                      src={streamUrl}
                      crossOrigin="anonymous"
                      onTimeUpdate={handleTimeUpdate}
                      onLoadedMetadata={() => {
                        if (videoRef.current) {
                          const d = videoRef.current.duration;
                          setDuration(Number.isFinite(d) && d > 0 ? d : Number(record?.duration_seconds || 0));
                          videoRef.current.playbackRate = playbackRate;
                        }
                      }}
                      onDurationChange={() => {
                        if (videoRef.current) {
                          const d = videoRef.current.duration;
                          if (Number.isFinite(d) && d > 0) setDuration(d);
                        }
                      }}
                      onPlay={() => setPlaying(true)}
                      onPause={() => setPlaying(false)}
                      onEnded={() => {
                        setPlaying(false);
                        if (videoRef.current && Number.isFinite(videoRef.current.currentTime)) {
                          const finalT = videoRef.current.currentTime;
                          setCurrentTime(finalT);
                          if (finalT > 0) setDuration(finalT);
                        }
                      }}
                      onError={() => setVideoError(true)}
                      onClick={togglePlay}
                      style={{
                        width: '100%',
                        height: '100%',
                        maxHeight: '100%',
                        objectFit: 'contain',
                        cursor: 'pointer',
                        display: isAudioOnly ? 'none' : 'block',
                      }}
                    />
                    {isAudioOnly && (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
                        <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'rgba(43, 108, 176, 0.22)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <Mic size={32} color="#60A5FA" />
                        </div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>Audio Meeting Recording</div>
                        <div style={{ fontSize: 12.5, color: '#94A3B8' }}>
                          Click play below or click any transcript sentence to jump to that moment.
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: 24, textAlign: 'center', color: '#94A3B8' }}>
                    <Video size={38} color="#64748B" />
                    <div style={{ fontWeight: 600, color: '#E2E8F0' }}>
                      {record?.recording_status === 'processing'
                        ? 'Recording is still processing...'
                        : record?.recording_status === 'failed' || videoError
                          ? 'Recording playback unavailable'
                          : 'No video/audio recording saved for this meeting'}
                    </div>
                    <div style={{ fontSize: 12.5, maxWidth: 340 }}>
                      You can still search, edit, and download the complete meeting transcript on the right.
                    </div>
                  </div>
                )}
              </div>

              {/* Custom Zoom-style Video Controls */}
              {hasRecording && !videoError && (() => {
                const startMs = record?.started_at ? new Date(record.started_at).getTime() : 0;
                const endMs = record?.ended_at ? new Date(record.ended_at).getTime() : 0;
                const wallSec = startMs && endMs && endMs > startMs ? Math.round((endMs - startMs) / 1000) : 0;
                const lastSegSec = transcript.length > 0 ? Math.ceil(getOffsetSec(transcript[transcript.length - 1].timestampMs)) + 3 : 0;
                const fallbackDur = Math.max(Number(record?.duration_seconds || 0), wallSec, lastSegSec, currentTime, 1);
                const effectiveDuration = duration > 0 ? duration : fallbackDur;
                return (
                <div style={{ padding: '10px 16px', background: 'rgba(15, 23, 42, 0.94)', borderTop: '1px solid rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input
                    type="range"
                    min={0}
                    max={effectiveDuration}
                    step={0.1}
                    value={Math.min(currentTime, effectiveDuration)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setCurrentTime(val);
                      if (videoRef.current) videoRef.current.currentTime = val;
                    }}
                    style={{ width: '100%', accentColor: '#2B6CB0', cursor: 'pointer' }}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ background: '#2B6CB0', color: '#fff', padding: '6px 10px' }}
                        onClick={togglePlay}
                      >
                        {playing ? <Pause size={15} /> : <Play size={15} />}
                      </button>
                      <span style={{ fontSize: 12.5, fontVariantNumeric: 'tabular-nums', color: '#E2E8F0' }}>
                        {formatPlaybackSec(currentTime)} / {formatPlaybackSec(effectiveDuration)}
                      </span>
                      <button type="button" className="btn-icon" style={{ color: '#E2E8F0' }} onClick={toggleMute}>
                        {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={muted ? 0 : volume}
                        onChange={(e) => handleVolumeChange(Number(e.target.value))}
                        style={{ width: 72, accentColor: '#60A5FA' }}
                      />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <select
                        value={playbackRate}
                        onChange={(e) => handleSpeedChange(Number(e.target.value))}
                        style={{
                          background: '#1E293B',
                          color: '#F8FAFC',
                          border: '1px solid rgba(255,255,255,0.16)',
                          borderRadius: 6,
                          padding: '4px 8px',
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                        title="Playback speed"
                      >
                        {SPEED_OPTIONS.map((sp) => (
                          <option key={sp} value={sp}>
                            {sp}x
                          </option>
                        ))}
                      </select>
                      <button type="button" className="btn-icon" style={{ color: '#E2E8F0' }} onClick={() => setShowDownloadMenu((v) => !v)} title="Download video with transcript">
                        <Download size={16} />
                      </button>
                      <button type="button" className="btn-icon" style={{ color: '#E2E8F0' }} onClick={toggleFullscreen} title="Full screen">
                        <Maximize size={16} />
                      </button>
                    </div>
                  </div>
                </div>
                );
              })()}
            </div>

            {/* Right Side: Synchronized Transcript & Summary Panel (~35% desktop) */}
            <div
              style={{
                flex: '1 1 340px',
                maxWidth: '100%',
                borderLeft: '1px solid var(--border-subtle)',
                background: 'var(--bg-surface)',
                display: 'flex',
                flexDirection: 'column',
                minHeight: 0,
                height: '100%',
              }}
            >
              {/* Panel Tabs */}
              <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', gap: 6, alignItems: 'center' }}>
                <button
                  type="button"
                  className={`btn btn-sm ${activeTab === 'transcript' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setActiveTab('transcript')}
                >
                  <FileText size={13} /> Transcript ({transcript.length})
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${activeTab === 'summary' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setActiveTab('summary')}
                >
                  <Sparkles size={13} /> AI Summary
                </button>
              </div>

              {activeTab === 'transcript' ? (
                <>
                  {/* Search Bar */}
                  <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                      <Search size={14} style={{ position: 'absolute', left: 9, top: 9, color: 'var(--text-muted)' }} />
                      <input
                        className="input"
                        placeholder="Search transcript..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{ paddingLeft: 28, paddingTop: 6, paddingBottom: 6, fontSize: 12.5 }}
                      />
                    </div>
                    {searchQuery.trim() && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--text-secondary)' }}>
                        <span>{matchingIds.length ? `${matchCursor + 1}/${matchingIds.length}` : '0'}</span>
                        <button type="button" className="btn-icon" onClick={() => jumpToSearchResult(matchCursor - 1)} disabled={matchingIds.length === 0}>
                          <ChevronUp size={14} />
                        </button>
                        <button type="button" className="btn-icon" onClick={() => jumpToSearchResult(matchCursor + 1)} disabled={matchingIds.length === 0}>
                          <ChevronDown size={14} />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Transcript List */}
                  <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {record?.transcript_status === 'failed' || (transcript.length === 0 && hasRecording) ? (
                      <div style={{ padding: 20, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                        <AlertCircle size={28} color="#F59E0B" />
                        <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                          {record?.transcript_status === 'failed' ? 'Transcription failed' : 'No transcript available yet'}
                        </div>
                        {retryMsg && <div style={{ fontSize: 12, color: '#EF4444' }}>{retryMsg}</div>}
                        {hasRecording && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={handleRetryTranscript} disabled={retryingTranscript}>
                            <RefreshCw size={13} /> {retryingTranscript ? 'Retrying...' : 'Retry Transcription'}
                          </button>
                        )}
                      </div>
                    ) : transcript.length === 0 ? (
                      <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                        No transcript available for this meeting.
                      </div>
                    ) : (
                      transcript.map((seg, index) => {
                        const speakerKey = seg.speakerId || seg.speakerName || `Speaker ${index + 1}`;
                        const speakerName = seg.speakerName?.trim() || `Speaker ${index + 1}`;
                        const speakerColor = speakerColorMap[speakerKey] || '#2B6CB0';
                        const participantMatch = participantsList.find((p) => p.id === seg.speakerId || p.name === speakerName);
                        const isActive = activeSegId === seg.id;
                        const isSearchMatch = matchingIds.includes(seg.id);
                        const isEditing = editingSegId === seg.id;

                        return (
                          <div
                            key={seg.id}
                            ref={(el) => {
                              segRefs.current[seg.id] = el;
                            }}
                            onClick={() => {
                              if (!isEditing) seekToSegment(seg);
                            }}
                            style={{
                              padding: '9px 11px',
                              borderRadius: 8,
                              cursor: isEditing ? 'default' : 'pointer',
                              background: isActive
                                ? 'rgba(43, 108, 176, 0.14)'
                                : isSearchMatch
                                  ? 'rgba(250, 204, 21, 0.12)'
                                  : 'var(--bg-subtle)',
                              borderLeft: isActive ? '3px solid #2B6CB0' : `3px solid ${speakerColor}`,
                              transition: 'background 0.15s ease',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                                <Avatar
                                  name={speakerName}
                                  avatarUrl={participantMatch?.avatar_url}
                                  color={participantMatch?.avatar_color || speakerColor}
                                  size={22}
                                />
                                <span style={{ fontSize: 12, fontWeight: 700, color: speakerColor, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {speakerName}
                                </span>
                                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                                  {formatTime12(seg.timestampMs, true)}
                                </span>
                                {seg.isEdited && (
                                  <span style={{ fontSize: 10, color: 'var(--text-muted)', fontStyle: 'italic' }}>(edited)</span>
                                )}
                              </div>
                              {!isEditing && (
                                <button
                                  type="button"
                                  className="btn-icon"
                                  title="Edit transcript or speaker"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setEditingSegId(seg.id);
                                    setEditSpeakerDraft(speakerName);
                                    setEditTextDraft(seg.text);
                                  }}
                                >
                                  <Edit3 size={13} />
                                </button>
                              )}
                            </div>

                            {isEditing ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                                <input
                                  className="input"
                                  value={editSpeakerDraft}
                                  onChange={(e) => setEditSpeakerDraft(e.target.value)}
                                  placeholder="Speaker name"
                                  style={{ padding: '4px 8px', fontSize: 12 }}
                                />
                                <textarea
                                  className="input"
                                  rows={2}
                                  value={editTextDraft}
                                  onChange={(e) => setEditTextDraft(e.target.value)}
                                  style={{ padding: '5px 8px', fontSize: 12.5 }}
                                />
                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingSegId(null)}>
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    disabled={savingEdit}
                                    onClick={() => saveSegmentEdit(seg.id)}
                                  >
                                    <Check size={13} /> {savingEdit ? 'Saving...' : 'Save'}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div style={{ fontSize: 13, lineHeight: 1.48, color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                                {renderHighlightedText(seg.text)}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                <div style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
                  <div>
                    <strong style={{ display: 'block', marginBottom: 4 }}>Overview</strong>
                    <div style={{ color: 'var(--text-secondary)', lineHeight: 1.5 }}>{record?.overview || 'No summary generated.'}</div>
                  </div>
                  {Array.isArray(record?.discussion_points) && record.discussion_points.length > 0 && (
                    <div>
                      <strong style={{ display: 'block', marginBottom: 4 }}>Key Discussion Points</strong>
                      <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--text-secondary)' }}>
                        {record.discussion_points.map((pt: string, i: number) => (
                          <li key={i}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {Array.isArray(record?.decisions) && record.decisions.length > 0 && (
                    <div>
                      <strong style={{ display: 'block', marginBottom: 4 }}>Decisions</strong>
                      {record.decisions.map((d: any) => (
                        <div key={d.id} style={{ color: 'var(--text-secondary)', marginBottom: 3 }}>• {d.text}</div>
                      ))}
                    </div>
                  )}
                  {Array.isArray(record?.action_items) && record.action_items.length > 0 && (
                    <div>
                      <strong style={{ display: 'block', marginBottom: 4 }}>Action Items</strong>
                      {record.action_items.map((a: any) => (
                        <div key={a.id} style={{ color: 'var(--text-secondary)', marginBottom: 3 }}>
                          • <strong>{a.assigneeName}:</strong> {a.text} {a.deadline ? `(${a.deadline})` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
