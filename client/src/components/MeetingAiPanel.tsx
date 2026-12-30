import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Mic,
  Pause,
  Play,
  Square,
  Search,
  Copy,
  Download,
  Check,
  CheckCircle2,
  Circle,
  Send,
  ShieldCheck,
  Edit3,
  Plus,
} from 'lucide-react';
import { api } from '../services/api';
import type { User } from '../types';

export interface TranscriptSegment {
  id: string;
  speakerId: string;
  speakerName: string;
  text: string;
  language: string;
  timestampMs: number;
}

export interface MeetingActionItem {
  id: string;
  text: string;
  assigneeName: string;
  deadline: string;
  status: 'open' | 'done';
  timestampMs?: number;
  segmentId?: string;
  convertedTask?: boolean;
}

export interface MeetingDecision {
  id: string;
  text: string;
  participants: string[];
  timestampMs: number;
  segmentId?: string;
}

export interface MeetingAnalysisState {
  overview: string;
  discussionPoints: string[];
  decisions: MeetingDecision[];
  actionItems: MeetingActionItem[];
  pendingQuestions: Array<{ id: string; text: string; speakerName: string; timestampMs: number }>;
  nextSteps: string[];
}

interface Props {
  title: string;
  currentUser: User;
  participants: User[];
  segments: TranscriptSegment[];
  transcriptionEnabled: boolean;
  transcriptionPaused: boolean;
  transcriptionLanguage: string;
  startedByName?: string | null;
  hasConsented: boolean | null;
  speechSupported: boolean;
  speechStatus?: string | null;
  interimText?: string;
  autoDownloadOnEnd?: boolean;
  hasRecording?: boolean;
  onToggleAutoDownload?: () => void;
  onDownloadRecordingAndTranscript?: () => void;
  onAddManualSegment?: (text: string) => void;
  onStartTranscription: () => void;
  onTogglePause: () => void;
  onStopTranscription: () => void;
  onChangeLanguage: (lang: string) => void;
  onConsent: (accepted: boolean) => void;
  analysis: MeetingAnalysisState | null;
  analyzing: boolean;
  panelMode?: 'transcript' | 'assistant';
  requestedTab?: 'transcript' | 'summary' | 'actions' | 'decisions' | 'ask';
  onRefreshAnalysis: () => void;
  onUpdateActionItems: (items: MeetingActionItem[]) => void;
}

export const MeetingAiPanel: React.FC<Props> = ({
  title,
  currentUser,
  participants,
  segments,
  transcriptionEnabled,
  transcriptionPaused,
  transcriptionLanguage,
  startedByName,
  hasConsented,
  speechSupported,
  speechStatus,
  interimText,
  autoDownloadOnEnd = true,
  hasRecording = false,
  onToggleAutoDownload,
  onDownloadRecordingAndTranscript,
  onAddManualSegment,
  onStartTranscription,
  onTogglePause,
  onStopTranscription,
  onChangeLanguage,
  onConsent,
  analysis,
  analyzing,
  panelMode = 'assistant',
  requestedTab,
  onRefreshAnalysis,
  onUpdateActionItems,
}) => {
  const [tab, setTab] = useState<'transcript' | 'summary' | 'actions' | 'decisions' | 'ask'>(requestedTab || 'transcript');

  useEffect(() => {
    if (requestedTab) setTab(requestedTab);
  }, [requestedTab]);
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);
  const [highlightedSegId, setHighlightedSegId] = useState<string | null>(null);
  const [editingActionId, setEditingActionId] = useState<string | null>(null);
  const [editActionText, setEditActionText] = useState('');
  const [qaInput, setQaInput] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [manualText, setManualText] = useState('');
  const [qaHistory, setQaHistory] = useState<
    Array<{ id: string; question: string; answer: string; citations: Array<{ id: string; speakerName: string; text: string; timestampMs: number }> }>
  >([]);

  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const segRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (tab === 'transcript' && !search.trim()) {
      transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [segments.length, tab, search]);

  const formatTime = (ms: number) =>
    new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });

  const filteredSegments = search.trim()
    ? segments.filter(
        (s) =>
          s.text.toLowerCase().includes(search.toLowerCase()) ||
          s.speakerName.toLowerCase().includes(search.toLowerCase())
      )
    : segments;

  const jumpToSegment = (segId?: string, timestampMs?: number) => {
    setTab('transcript');
    setSearch('');
    const target =
      segId && segRefs.current[segId]
        ? segId
        : segments.find((s) => Math.abs(s.timestampMs - (timestampMs || 0)) < 2000)?.id;
    if (!target) return;
    setHighlightedSegId(target);
    requestAnimationFrame(() => {
      segRefs.current[target]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    setTimeout(() => setHighlightedSegId((cur) => (cur === target ? null : cur)), 2500);
  };

  const copyTranscript = async () => {
    const text = segments.map((s) => `${formatTime(s.timestampMs)} – ${s.speakerName}: ${s.text}`).join('\n');
    await navigator.clipboard.writeText(text || 'No transcript recorded yet.');
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const downloadTranscript = () => {
    const text = segments.map((s) => `${formatTime(s.timestampMs)} – ${s.speakerName}: ${s.text}`).join('\n');
    const blob = new Blob([`Meeting: ${title}\n\n${text}`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^a-z0-9-_]+/gi, '_')}_transcript.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleAsk = async (qOverride?: string) => {
    const q = (qOverride ?? qaInput).trim();
    if (!q || qaLoading) return;
    if (!qOverride) setQaInput('');
    setQaLoading(true);
    try {
      const res = await api.askMeetingAi({
        question: q,
        title,
        segments,
        participantNames: participants.map((p) => p.name),
      });
      setQaHistory((prev) => [
        ...prev,
        { id: `${Date.now()}`, question: q, answer: res.answer, citations: res.citations },
      ]);
    } catch {
      setQaHistory((prev) => [
        ...prev,
        { id: `${Date.now()}`, question: q, answer: 'Unable to analyze transcript right now. Please try again.', citations: [] },
      ]);
    } finally {
      setQaLoading(false);
    }
  };

  const statusColor = !transcriptionEnabled ? '#94A3B8' : transcriptionPaused ? '#F59E0B' : '#10B981';
  const statusLabel = !transcriptionEnabled
    ? 'Off'
    : transcriptionPaused
    ? 'Paused'
    : 'Live';

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, gap: 10 }}>
      {/* Transcription Status & Controls (shown in Transcript mode, or compact status in AI Assistant) */}
      {panelMode === 'transcript' && (
        <div
          style={{
            padding: '8px 10px',
            borderRadius: 10,
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: statusColor }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: statusColor }} />
            Transcription: {statusLabel}
          </span>
          <select
            value={transcriptionLanguage}
            onChange={(e) => onChangeLanguage(e.target.value)}
            style={{
              background: '#1E293B',
              color: '#E2E8F0',
              border: '1px solid #334155',
              borderRadius: 6,
              padding: '2px 6px',
              fontSize: 11.5,
            }}
            title="Transcription language"
          >
            <option value="en-US">English (US)</option>
            <option value="en-GB">English (UK)</option>
            <option value="es-ES">Spanish</option>
            <option value="fr-FR">French</option>
            <option value="de-DE">German</option>
            <option value="hi-IN">Hindi</option>
            <option value="ja-JP">Japanese</option>
          </select>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {!transcriptionEnabled ? (
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#2B6CB0', color: '#fff', flex: 1, fontSize: 12 }}
              onClick={onStartTranscription}
            >
              <Mic size={13} /> Start Live Transcription
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', flex: 1, fontSize: 12 }}
                onClick={onTogglePause}
              >
                {transcriptionPaused ? <><Play size={13} /> Resume</> : <><Pause size={13} /> Pause</>}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: 'rgba(239,68,68,0.22)', color: '#FCA5A5', fontSize: 12 }}
                onClick={onStopTranscription}
              >
                <Square size={12} /> Stop
              </button>
            </>
          )}
        </div>

        {transcriptionEnabled && hasConsented === null && (
          <div
            style={{
              padding: 8,
              borderRadius: 8,
              background: 'rgba(43, 108, 176, 0.22)',
              border: '1px solid rgba(147, 197, 253, 0.35)',
              fontSize: 11.5,
              lineHeight: 1.4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700, marginBottom: 4 }}>
              <ShieldCheck size={13} color="#93C5FD" />
              {startedByName ? `${startedByName} started transcription` : 'Transcription started'}
            </div>
            <div style={{ color: '#CBD5E1', marginBottom: 6 }}>
              Consent to capture your speech for live transcript &amp; encrypted meeting summary?
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: '#10B981', color: '#fff', fontSize: 11, padding: '3px 8px' }}
                onClick={() => onConsent(true)}
              >
                Allow My Audio
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: 'rgba(255,255,255,0.1)', color: '#E2E8F0', fontSize: 11, padding: '3px 8px' }}
                onClick={() => onConsent(false)}
              >
                Decline
              </button>
            </div>
          </div>
        )}

        {transcriptionEnabled && !speechSupported && (
          <div style={{ fontSize: 11, color: '#FBBF24' }}>
            Browser Web Speech API unavailable (try Chrome/Edge) — you can still type notes below or use server STT.
          </div>
        )}
        {transcriptionEnabled && speechStatus && (
          <div style={{ fontSize: 11, color: '#FBBF24' }}>{speechStatus}</div>
        )}
        {onToggleAutoDownload && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#CBD5E1', cursor: 'pointer' }}>
            <input type="checkbox" checked={autoDownloadOnEnd} onChange={onToggleAutoDownload} />
            Auto-download transcript &amp; recording on call end
          </label>
        )}
        {hasRecording && onDownloadRecordingAndTranscript && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#6EE7B7', fontSize: 11.5 }}
            onClick={onDownloadRecordingAndTranscript}
          >
            <Download size={12} /> Download Recording + Transcript
          </button>
        )}
        </div>
      )}

      {/* Sub-Tabs (AI Assistant shows Summary, Actions, Decisions, Ask AI; Transcript mode shows Live Transcript directly) */}
      {panelMode === 'assistant' && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {(
            [
              ['summary', 'Summary'],
              ['actions', `Actions (${analysis?.actionItems.length || 0})`],
              ['decisions', `Decisions (${analysis?.decisions.length || 0})`],
              ['ask', 'Ask AI'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setTab(k);
                if (k !== 'ask' && !analysis) onRefreshAnalysis();
              }}
              style={{
                background: tab === k ? '#2B6CB0' : 'rgba(255,255,255,0.08)',
                color: '#fff',
                padding: '4px 8px',
                fontSize: 11.5,
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Tab 1: Live Transcript */}
      {tab === 'transcript' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, gap: 8 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search size={13} style={{ position: 'absolute', left: 8, top: 8, color: '#94A3B8' }} />
              <input
                className="input"
                placeholder="Search transcript..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ background: '#1E293B', borderColor: '#334155', color: '#fff', padding: '5px 8px 5px 26px', fontSize: 12 }}
              />
            </div>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', padding: '5px 8px' }}
              onClick={copyTranscript}
              title="Copy transcript"
            >
              {copied ? <Check size={13} color="#34D399" /> : <Copy size={13} />}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', padding: '5px 8px' }}
              onClick={downloadTranscript}
              title="Download transcript"
            >
              <Download size={13} />
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 2 }}>
            {filteredSegments.length === 0 && !interimText ? (
              <div style={{ color: '#94A3B8', fontSize: 12.5, textAlign: 'center', padding: '24px 8px' }}>
                {transcriptionEnabled
                  ? 'Listening... Speak into your microphone to see live transcription.'
                  : 'Click "Start Live Transcription" above to capture speech with speaker names & timestamps.'}
              </div>
            ) : (
              <>
                {filteredSegments.map((s) => (
                  <div
                    key={s.id}
                    ref={(el) => {
                      segRefs.current[s.id] = el;
                    }}
                    style={{
                      padding: '7px 9px',
                      borderRadius: 8,
                      background: highlightedSegId === s.id ? 'rgba(43, 108, 176, 0.35)' : 'rgba(255,255,255,0.05)',
                      border: highlightedSegId === s.id ? '1px solid #60A5FA' : '1px solid rgba(255,255,255,0.06)',
                      fontSize: 12.5,
                      lineHeight: 1.45,
                    }}
                  >
                    <div style={{ fontSize: 11, color: '#93C5FD', fontWeight: 700, marginBottom: 2 }}>
                      {formatTime(s.timestampMs)} – {s.speakerName}
                    </div>
                    <div style={{ color: '#F1F5F9', wordBreak: 'break-word' }}>{s.text}</div>
                  </div>
                ))}
                {interimText && (
                  <div
                    style={{
                      padding: '7px 9px',
                      borderRadius: 8,
                      background: 'rgba(16, 185, 129, 0.12)',
                      border: '1px dashed rgba(52, 211, 153, 0.45)',
                      fontSize: 12.5,
                      lineHeight: 1.45,
                    }}
                  >
                    <div style={{ fontSize: 11, color: '#6EE7B7', fontWeight: 700, marginBottom: 2 }}>
                      {currentUser.name} (listening...)
                    </div>
                    <div style={{ color: '#E2E8F0', fontStyle: 'italic' }}>{interimText}</div>
                  </div>
                )}
              </>
            )}
            <div ref={transcriptEndRef} />
          </div>

          {onAddManualSegment && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualText.trim()) return;
                onAddManualSegment(manualText.trim());
                setManualText('');
              }}
              style={{ display: 'flex', gap: 6 }}
            >
              <input
                className="input"
                placeholder="Add spoken note to transcript..."
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                style={{ background: '#1E293B', borderColor: '#334155', color: '#fff', fontSize: 12, padding: '5px 8px' }}
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={!manualText.trim()}>
                <Plus size={13} />
              </button>
            </form>
          )}
        </div>
      )}

      {/* Tab 2: AI Summary */}
      {tab === 'summary' && (
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700, color: '#E2E8F0' }}>Live Meeting Intelligence</span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 11.5 }}
              onClick={onRefreshAnalysis}
              disabled={analyzing}
            >
              {analyzing ? 'Analyzing...' : 'Refresh'}
            </button>
          </div>
          {!analysis ? (
            <div style={{ color: '#94A3B8' }}>Click Refresh to generate summary from the live transcript.</div>
          ) : (
            <>
              <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.06)', lineHeight: 1.5 }}>
                <div style={{ fontWeight: 700, marginBottom: 4, color: '#93C5FD' }}>Overview</div>
                <div>{analysis.overview}</div>
              </div>
              <div>
                <div style={{ fontWeight: 700, marginBottom: 5, color: '#93C5FD' }}>Key Discussion Points</div>
                {analysis.discussionPoints.length === 0 ? (
                  <div style={{ color: '#94A3B8' }}>No discussion points captured yet.</div>
                ) : (
                  <ul style={{ paddingLeft: 16, margin: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {analysis.discussionPoints.map((p, i) => (
                      <li key={i} style={{ color: '#E2E8F0' }}>{p}</li>
                    ))}
                  </ul>
                )}
              </div>
              {analysis.pendingQuestions.length > 0 && (
                <div>
                  <div style={{ fontWeight: 700, marginBottom: 5, color: '#FBBF24' }}>Pending Questions</div>
                  <ul style={{ paddingLeft: 16, margin: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {analysis.pendingQuestions.map((q) => (
                      <li key={q.id} style={{ color: '#FDE68A' }}>{q.speakerName}: {q.text}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Tab 3: Action Items */}
      {tab === 'actions' && (
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700 }}>Tasks &amp; Action Items</span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 11.5 }}
              onClick={onRefreshAnalysis}
            >
              Extract
            </button>
          </div>
          {!analysis || analysis.actionItems.length === 0 ? (
            <div style={{ color: '#94A3B8' }}>No action items detected yet.</div>
          ) : (
            analysis.actionItems.map((item) => (
              <div
                key={item.id}
                style={{
                  padding: 9,
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7 }}>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateActionItems(
                        analysis.actionItems.map((x) =>
                          x.id === item.id ? { ...x, status: x.status === 'done' ? 'open' : 'done' } : x
                        )
                      )
                    }
                    style={{ color: item.status === 'done' ? '#34D399' : '#94A3B8', marginTop: 2 }}
                  >
                    {item.status === 'done' ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                  </button>
                  {editingActionId === item.id ? (
                    <div style={{ flex: 1, display: 'flex', gap: 4 }}>
                      <input
                        className="input"
                        value={editActionText}
                        onChange={(e) => setEditActionText(e.target.value)}
                        style={{ background: '#1E293B', borderColor: '#334155', color: '#fff', padding: '3px 6px', fontSize: 12 }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ background: '#10B981', color: '#fff', padding: '3px 8px' }}
                        onClick={() => {
                          onUpdateActionItems(
                            analysis.actionItems.map((x) => (x.id === item.id ? { ...x, text: editActionText } : x))
                          );
                          setEditingActionId(null);
                        }}
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <div
                      style={{
                        flex: 1,
                        textDecoration: item.status === 'done' ? 'line-through' : 'none',
                        color: item.status === 'done' ? '#94A3B8' : '#F1F5F9',
                      }}
                    >
                      {item.text}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingActionId(item.id);
                      setEditActionText(item.text);
                    }}
                    style={{ color: '#94A3B8' }}
                    title="Edit task"
                  >
                    <Edit3 size={13} />
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                  <select
                    value={item.assigneeName}
                    onChange={(e) =>
                      onUpdateActionItems(
                        analysis.actionItems.map((x) => (x.id === item.id ? { ...x, assigneeName: e.target.value } : x))
                      )
                    }
                    style={{
                      background: '#1E293B',
                      color: '#CBD5E1',
                      border: '1px solid #334155',
                      borderRadius: 6,
                      padding: '2px 6px',
                      fontSize: 11,
                    }}
                  >
                    {[currentUser, ...participants].map((p) => (
                      <option key={p.id} value={p.name}>{p.name}</option>
                    ))}
                  </select>
                  {item.deadline && (
                    <span style={{ fontSize: 11, color: '#FBBF24' }}>Due: {item.deadline}</span>
                  )}
                  <span style={{ fontSize: 11, color: item.convertedTask ? '#34D399' : '#93C5FD', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <Plus size={11} /> {item.convertedTask ? 'Saved as Task' : 'Auto-saved on end'}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 4: Key Decisions */}
      {tab === 'decisions' && (
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5 }}>
          {!analysis || analysis.decisions.length === 0 ? (
            <div style={{ color: '#94A3B8' }}>No explicit decisions detected yet.</div>
          ) : (
            analysis.decisions.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => jumpToSegment(d.segmentId, d.timestampMs)}
                style={{
                  textAlign: 'left',
                  padding: 9,
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  color: '#F1F5F9',
                  cursor: 'pointer',
                }}
                title="Jump to transcript section"
              >
                <div style={{ fontSize: 11, color: '#34D399', fontWeight: 700, marginBottom: 3 }}>
                  {formatTime(d.timestampMs)} • {d.participants.join(', ')}
                </div>
                <div>{d.text}</div>
              </button>
            ))
          )}
        </div>
      )}

      {/* Tab 5: Ask AI */}
      {tab === 'ask' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, gap: 8 }}>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {['What decisions were made?', 'What tasks were assigned to me?', 'Summarize the last 10 minutes'].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleAsk(q)}
                style={{
                  fontSize: 11,
                  padding: '3px 7px',
                  borderRadius: 999,
                  background: 'rgba(43, 108, 176, 0.25)',
                  color: '#BFDBFE',
                  border: '1px solid rgba(147, 197, 253, 0.3)',
                }}
              >
                {q}
              </button>
            ))}
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {qaHistory.length === 0 ? (
              <div style={{ color: '#94A3B8', fontSize: 12.5, textAlign: 'center', padding: '18px 8px' }}>
                Ask anything about this meeting. Answers only use the live transcript and include timestamp citations.
              </div>
            ) : (
              qaHistory.map((item) => (
                <div key={item.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5 }}>
                  <div style={{ alignSelf: 'flex-end', background: '#2B6CB0', color: '#fff', padding: '6px 10px', borderRadius: 10 }}>
                    {item.question}
                  </div>
                  <div style={{ background: 'rgba(255,255,255,0.06)', padding: '8px 10px', borderRadius: 10, whiteSpace: 'pre-line', lineHeight: 1.45 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#93C5FD', fontWeight: 700, fontSize: 11.5, marginBottom: 4 }}>
                      <Sparkles size={12} /> AI Assistant
                    </div>
                    <div>{item.answer}</div>
                    {item.citations.length > 0 && (
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                        {item.citations.map((c, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => jumpToSegment(c.id, c.timestampMs)}
                            style={{
                              fontSize: 11,
                              padding: '2px 6px',
                              borderRadius: 6,
                              background: 'rgba(147, 197, 253, 0.16)',
                              color: '#93C5FD',
                            }}
                          >
                            {formatTime(c.timestampMs)} {c.speakerName}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAsk();
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              className="input"
              placeholder="Ask about decisions, tasks, deadlines..."
              value={qaInput}
              onChange={(e) => setQaInput(e.target.value)}
              style={{ background: '#1E293B', borderColor: '#334155', color: '#fff', fontSize: 12.5 }}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={qaLoading || !qaInput.trim()}>
              <Send size={13} />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
