import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Search,
  Clock,
  Users,
  CheckCircle2,
  Circle,
  Download,
  Share2,
  Trash2,
  Edit3,
  Plus,
  X,
  Play,
  Video,
} from 'lucide-react';
import { api } from '../services/api';
import { MeetingRecordingPlayerModal } from './MeetingRecordingPlayerModal';
import { exportTranscriptTxt } from '../utils/transcriptExport';

interface MeetingRecordSummary {
  id: string;
  title: string;
  call_type: 'audio' | 'video';
  is_group: boolean;
  participants: Array<{ id: string; name: string }>;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  overview: string;
  discussion_points: string[];
  decisions: Array<{ id: string; text: string; participants: string[]; timestampMs: number }>;
  action_items: Array<{ id: string; text: string; assigneeName: string; deadline: string; status: 'open' | 'done' }>;
  pending_questions: Array<{ id: string; text: string; speakerName: string; timestampMs: number }>;
  next_steps: string[];
  retention_days: number;
  recording_url?: string;
  recording_status?: string;
  transcript_status?: string;
  transcript_edited?: boolean;
}

export const MeetingHistoryPanel: React.FC = () => {
  const [records, setRecords] = useState<MeetingRecordSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'audio' | 'video' | 'actions'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ record: MeetingRecordSummary; transcript: any[]; tasks: any[] } | null>(null);
  const [transcriptSearch, setTranscriptSearch] = useState('');
  const [editingOverview, setEditingOverview] = useState(false);
  const [overviewDraft, setOverviewDraft] = useState('');
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [playbackRecordId, setPlaybackRecordId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingBulk, setDeletingBulk] = useState(false);
  const [downloadedTranscriptId, setDownloadedTranscriptId] = useState<string | null>(null);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setDeletingBulk(true);
    try {
      await Promise.all(selectedIds.map((id) => api.deleteMeetingHistory(id)));
      setSelectedIds([]);
      setSelectMode(false);
      await loadHistory();
    } finally {
      setDeletingBulk(false);
    }
  };

  const loadHistory = async () => {
    setLoading(true);
    try {
      const res = await api.getMeetingHistory(search, filterType);
      setRecords(res.records || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [search, filterType]);

  useEffect(() => {
    const onFinalized = () => loadHistory();
    window.addEventListener('connectors:meeting-finalized', onFinalized);
    return () => window.removeEventListener('connectors:meeting-finalized', onFinalized);
  }, []);

  const openDetail = async (id: string) => {
    setSelectedId(id);
    setDetail(null);
    setEditingOverview(false);
    setShareMsg(null);
    const res = await api.getMeetingHistoryDetail(id);
    setDetail(res);
    setOverviewDraft(res.record.overview || '');
  };

  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s}s`;
  };

  const exportMarkdown = () => {
    if (!detail) return;
    const { record, transcript } = detail;
    const md = [
      `# Meeting: ${record.title}`,
      `Date: ${new Date(record.started_at).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })} | Duration: ${formatDuration(record.duration_seconds)}`,
      `Participants: ${record.participants.map((p) => p.name).join(', ')}`,
      '',
      '## Overview',
      record.overview,
      '',
      '## Key Discussion Points',
      ...(record.discussion_points.length ? record.discussion_points.map((d, i) => `${i + 1}. ${d}`) : ['- None']),
      '',
      '## Decisions',
      ...(record.decisions.length ? record.decisions.map((d) => `- ${d.text}`) : ['- None']),
      '',
      '## Action Items',
      ...(record.action_items.length
        ? record.action_items.map((a) => `- [${a.status === 'done' ? 'x' : ' '}] ${a.assigneeName}: ${a.text}${a.deadline ? ` – ${a.deadline}` : ''}`)
        : ['- None']),
      '',
      '## Pending Questions',
      ...(record.pending_questions.length ? record.pending_questions.map((q) => `- ${q.speakerName}: ${q.text}`) : ['- None']),
      '',
      '## Next Steps',
      ...(record.next_steps.length ? record.next_steps.map((n) => `- ${n}`) : ['- None']),
      '',
      '## Transcript',
      ...transcript.map((t) => `${new Date(t.timestampMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })} – ${t.speakerName}: ${t.text}`),
    ].join('\n');

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${record.title.replace(/[^a-z0-9-_]+/gi, '_')}_summary.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sparkles size={18} color="var(--brand-primary)" />
          <div>
            <h3 style={{ fontSize: 16 }}>AI Meeting History &amp; Summaries</h3>
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Search encrypted transcripts, review AI summaries, manage tasks, or share with participants
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 9, top: 9, color: 'var(--text-muted)' }} />
            <input
              className="input"
              placeholder="Search meetings, topics, people..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingLeft: 28, paddingTop: 6, paddingBottom: 6, fontSize: 12.5, width: 230 }}
            />
          </div>
          {(['all', 'audio', 'video', 'actions'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`btn btn-sm ${filterType === f ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilterType(f)}
            >
              {f === 'all' ? 'All' : f === 'actions' ? 'Has Actions' : f.toUpperCase()}
            </button>
          ))}
          {records.length > 0 && (
            <button
              type="button"
              className={`btn btn-sm ${selectMode ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                setSelectMode((v) => !v);
                setSelectedIds([]);
              }}
            >
              {selectMode ? 'Done' : 'Select'}
            </button>
          )}
        </div>
      </div>

      {selectMode && records.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 8,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>
            {selectedIds.length} of {records.length} selected
          </span>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setSelectedIds(selectedIds.length === records.length ? [] : records.map((r) => r.id))
              }
            >
              {selectedIds.length === records.length ? 'Clear All' : `Select All (${records.length})`}
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={selectedIds.length === 0 || deletingBulk}
              onClick={handleBulkDelete}
            >
              <Trash2 size={13} /> {deletingBulk ? 'Deleting...' : `Delete Selected (${selectedIds.length})`}
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '16px 0' }}>Loading meeting history...</div>
      ) : records.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '18px 0' }}>
          No AI meeting summaries saved yet. Start live transcription in any call or meeting to generate one automatically.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
          {records.map((r) => {
            const isChecked = selectedIds.includes(r.id);
            return (
            <button
              key={r.id}
              type="button"
              className="card"
              onClick={() => (selectMode ? toggleSelect(r.id) : openDetail(r.id))}
              style={{
                padding: 14,
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                cursor: 'pointer',
                borderColor: isChecked ? 'var(--brand-primary)' : undefined,
                background: isChecked ? 'var(--brand-soft)' : undefined,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                  {selectMode && (
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelect(r.id)}
                      onClick={(e) => e.stopPropagation()}
                      style={{ width: 15, height: 15, accentColor: '#2B6CB0', cursor: 'pointer', flexShrink: 0 }}
                    />
                  )}
                  <span style={{ fontWeight: 700, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.title}
                  </span>
                </div>
                <span className="badge" style={{ fontSize: 10.5 }}>{r.call_type.toUpperCase()}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Clock size={12} /> {new Date(r.started_at).toLocaleDateString()} • {formatDuration(r.duration_seconds)}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Users size={12} /> {r.participants.length}
                </span>
              </div>
              <div
                style={{
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                  lineHeight: 1.4,
                }}
              >
                {r.overview}
              </div>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--brand-primary)' }}>
                {r.action_items.length} action item(s) • {r.decisions.length} decision(s)
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 2 }} onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ fontSize: 11.5, padding: '4px 9px' }}
                  onClick={() => setPlaybackRecordId(r.id)}
                >
                  <Play size={12} /> {r.recording_status === 'ready' ? 'View Recording' : 'View Transcript'}
                </button>
                {r.recording_status === 'ready' && (
                  <a
                    className="btn btn-secondary btn-sm"
                    style={{ fontSize: 11.5, padding: '4px 9px', textDecoration: 'none' }}
                    href={api.getMeetingRecordingStreamUrl(r.id, true)}
                    download
                  >
                    <Download size={12} /> Recording
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ fontSize: 11.5, padding: '4px 9px' }}
                  onClick={async () => {
                    const d = await api.getMeetingHistoryDetail(r.id);
                    exportTranscriptTxt(
                      {
                        title: d.record.title,
                        startedAt: d.record.started_at,
                        durationSeconds: Number(d.record.duration_seconds || 0),
                        participants: d.record.participants || [],
                      },
                      d.transcript || []
                    );
                    setDownloadedTranscriptId(r.id);
                    setTimeout(() => setDownloadedTranscriptId((cur) => (cur === r.id ? null : cur)), 2000);
                  }}
                >
                  <Download size={12} /> {downloadedTranscriptId === r.id ? 'Downloaded' : 'Transcript'}
                </button>
              </div>
            </button>
            );
          })}
        </div>
      )}

      {/* Detail Modal */}
      {selectedId && (
        <div className="modal-backdrop" onClick={() => setSelectedId(null)}>
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', maxWidth: 820, maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}
          >
            <div className="modal-header">
              <div>
                <h3>{detail?.record.title || 'Loading Meeting...'}</h3>
                {detail && (
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {new Date(detail.record.started_at).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })} • {formatDuration(detail.record.duration_seconds)} •{' '}
                    {detail.record.participants.map((p) => p.name).join(', ')}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {detail && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setPlaybackRecordId(detail.record.id);
                        setSelectedId(null);
                      }}
                    >
                      <Video size={14} /> Open Synced Player
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={async () => {
                        const res = await api.shareMeetingSummary(detail.record.id);
                        setShareMsg(`Shared with ${res.sharedWith} participant(s)`);
                      }}
                    >
                      <Share2 size={14} /> Share
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={exportMarkdown}>
                      <Download size={14} /> Export
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={async () => {
                        await api.deleteMeetingHistory(detail.record.id);
                        setSelectedId(null);
                        loadHistory();
                      }}
                      title="Delete meeting record & encrypted transcript"
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
                <button className="btn-icon" onClick={() => setSelectedId(null)}>
                  <X size={18} />
                </button>
              </div>
            </div>

            {shareMsg && (
              <div style={{ padding: '6px 20px', background: 'var(--brand-soft)', color: 'var(--brand-primary)', fontSize: 12.5, fontWeight: 600 }}>
                {shareMsg}
              </div>
            )}

            <div className="modal-body" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16, fontSize: 13.5 }}>
              {!detail ? (
                <div style={{ color: 'var(--text-muted)', padding: '24px 0', textAlign: 'center' }}>Loading encrypted transcript &amp; summary...</div>
              ) : (
                <>
                  {/* Overview (editable) */}
                  <div className="card" style={{ padding: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong style={{ fontSize: 13.5 }}>Meeting Overview</strong>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingOverview((v) => !v)}>
                        <Edit3 size={13} /> {editingOverview ? 'Cancel' : 'Edit'}
                      </button>
                    </div>
                    {editingOverview ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <textarea
                          className="input"
                          rows={3}
                          value={overviewDraft}
                          onChange={(e) => setOverviewDraft(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ alignSelf: 'flex-end' }}
                          onClick={async () => {
                            await api.updateMeetingHistory(detail.record.id, { overview: overviewDraft });
                            setDetail({ ...detail, record: { ...detail.record, overview: overviewDraft } });
                            setEditingOverview(false);
                            loadHistory();
                          }}
                        >
                          Save Overview
                        </button>
                      </div>
                    ) : (
                      <div style={{ lineHeight: 1.5, color: 'var(--text-secondary)' }}>{detail.record.overview}</div>
                    )}
                  </div>

                  {/* Discussion Points & Decisions */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                    <div className="card" style={{ padding: 14 }}>
                      <strong style={{ display: 'block', marginBottom: 8 }}>Key Discussion Points</strong>
                      {detail.record.discussion_points.length === 0 ? (
                        <div style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>None recorded.</div>
                      ) : (
                        <ul style={{ paddingLeft: 18, margin: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                          {detail.record.discussion_points.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="card" style={{ padding: 14 }}>
                      <strong style={{ display: 'block', marginBottom: 8 }}>Decisions Made</strong>
                      {detail.record.decisions.length === 0 ? (
                        <div style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>No decisions recorded.</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {detail.record.decisions.map((d) => (
                            <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                              <span>• {d.text}</span>
                              <button
                                type="button"
                                style={{ color: 'var(--danger)', fontSize: 11.5 }}
                                onClick={async () => {
                                  const next = detail.record.decisions.filter((x) => x.id !== d.id);
                                  await api.updateMeetingHistory(detail.record.id, { decisions: next });
                                  setDetail({ ...detail, record: { ...detail.record, decisions: next } });
                                }}
                                title="Remove incorrect decision"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action Items & Connectors Tasks */}
                  <div className="card" style={{ padding: 14 }}>
                    <strong style={{ display: 'block', marginBottom: 8 }}>Action Items &amp; Tasks</strong>
                    {detail.record.action_items.length === 0 ? (
                      <div style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>No action items extracted.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {detail.record.action_items.map((a) => (
                          <div key={a.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              onClick={async () => {
                                const next = detail.record.action_items.map((x) =>
                                  x.id === a.id ? { ...x, status: x.status === 'done' ? ('open' as const) : ('done' as const) } : x
                                );
                                await api.updateMeetingHistory(detail.record.id, { action_items: next });
                                setDetail({ ...detail, record: { ...detail.record, action_items: next } });
                              }}
                              style={{ display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', flex: 1 }}
                            >
                              {a.status === 'done' ? <CheckCircle2 size={16} color="var(--success)" /> : <Circle size={16} color="var(--text-muted)" />}
                              <span style={{ textDecoration: a.status === 'done' ? 'line-through' : 'none' }}>
                                <strong>{a.assigneeName}:</strong> {a.text} {a.deadline ? `(${a.deadline})` : ''}
                              </span>
                            </button>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={async () => {
                                  const res = await api.createMeetingTask(detail.record.id, {
                                    title: a.text,
                                    assigneeName: a.assigneeName,
                                    dueText: a.deadline,
                                  });
                                  setDetail({ ...detail, tasks: [...detail.tasks, res.task] });
                                }}
                              >
                                <Plus size={12} /> Save as Task
                              </button>
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={async () => {
                                  const next = detail.record.action_items.filter((x) => x.id !== a.id);
                                  await api.updateMeetingHistory(detail.record.id, { action_items: next });
                                  setDetail({ ...detail, record: { ...detail.record, action_items: next } });
                                }}
                                title="Delete action item"
                              >
                                <Trash2 size={13} color="var(--danger)" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {detail.tasks.length > 0 && (
                      <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 6 }}>
                          Connectors Tasks ({detail.tasks.length})
                        </div>
                        {detail.tasks.map((t) => (
                          <div key={t.id} style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                            <button
                              type="button"
                              onClick={async () => {
                                const nextStatus = t.status === 'done' ? 'open' : 'done';
                                await api.updateMeetingTask(t.id, { status: nextStatus });
                                setDetail({
                                  ...detail,
                                  tasks: detail.tasks.map((x) => (x.id === t.id ? { ...x, status: nextStatus } : x)),
                                });
                              }}
                            >
                              {t.status === 'done' ? <CheckCircle2 size={14} color="var(--success)" /> : <Circle size={14} color="var(--text-muted)" />}
                            </button>
                            <span style={{ textDecoration: t.status === 'done' ? 'line-through' : 'none' }}>
                              {t.title} {t.assignee_name ? `— ${t.assignee_name}` : ''} {t.due_text ? `(${t.due_text})` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Pending Questions & Next Steps */}
                  {(detail.record.pending_questions.length > 0 || detail.record.next_steps.length > 0) && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                      <div className="card" style={{ padding: 14 }}>
                        <strong style={{ display: 'block', marginBottom: 8 }}>Pending Questions</strong>
                        {detail.record.pending_questions.length === 0 ? (
                          <div style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>None.</div>
                        ) : (
                          detail.record.pending_questions.map((q) => (
                            <div key={q.id} style={{ marginBottom: 4 }}>• {q.speakerName}: {q.text}</div>
                          ))
                        )}
                      </div>
                      <div className="card" style={{ padding: 14 }}>
                        <strong style={{ display: 'block', marginBottom: 8 }}>Next Steps</strong>
                        {detail.record.next_steps.length === 0 ? (
                          <div style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>None.</div>
                        ) : (
                          detail.record.next_steps.map((n, i) => <div key={i} style={{ marginBottom: 4 }}>• {n}</div>)
                        )}
                      </div>
                    </div>
                  )}

                  {/* Searchable Decrypted Transcript */}
                  <div className="card" style={{ padding: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
                      <strong>Searchable Transcript ({detail.transcript.length})</strong>
                      <input
                        className="input"
                        placeholder="Search transcript..."
                        value={transcriptSearch}
                        onChange={(e) => setTranscriptSearch(e.target.value)}
                        style={{ width: 220, padding: '4px 10px', fontSize: 12.5 }}
                      />
                    </div>
                    <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {detail.transcript
                        .filter(
                          (t) =>
                            !transcriptSearch.trim() ||
                            t.text.toLowerCase().includes(transcriptSearch.toLowerCase()) ||
                            t.speakerName.toLowerCase().includes(transcriptSearch.toLowerCase())
                        )
                        .map((t) => (
                          <div key={t.id} style={{ fontSize: 12.5, padding: '6px 8px', borderRadius: 6, background: 'var(--bg-subtle)' }}>
                            <strong style={{ color: 'var(--brand-primary)' }}>
                              {new Date(t.timestampMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })} – {t.speakerName}:
                            </strong>{' '}
                            {t.text}
                          </div>
                        ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {playbackRecordId && (
        <MeetingRecordingPlayerModal
          recordId={playbackRecordId}
          onClose={() => setPlaybackRecordId(null)}
          onRecordUpdated={() => void loadHistory()}
        />
      )}
    </div>
  );
};
