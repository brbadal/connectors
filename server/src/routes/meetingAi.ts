import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { v4 as uuid } from 'uuid';
import { db, uploadRoot } from '../db/database.js';
import { requireAuth, verifyToken, type AuthenticatedRequest } from '../utils/auth.js';
import { encryptTranscript, decryptTranscript } from '../utils/transcriptCrypto.js';

const router = Router();
const recordingsDir = path.join(uploadRoot, 'recordings');

const recordingStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(recordingsDir, { recursive: true });
    cb(null, recordingsDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.webm';
    const safeId = String(req.params.id || 'rec').replace(/[^a-zA-Z0-9_-]/g, '');
    cb(null, `${safeId}-${Date.now()}${ext}`);
  },
});

const recordingUpload = multer({
  storage: recordingStorage,
  limits: { fileSize: 500 * 1024 * 1024 },
});

// Stream or download meeting recording (supports HTTP Range requests + ?token= for <video> and <a download>)
router.get('/history/:id/recording/stream', async (req, res) => {
  const header = req.headers.authorization || '';
  const rawToken = header.startsWith('Bearer ')
    ? header.slice(7).trim()
    : String(req.query.token || '').trim();
  if (!rawToken) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const payload = verifyToken(rawToken);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired token' });
    return;
  }

  const id = String(req.params.id);
  const rec = await db.get<Record<string, unknown>>('SELECT * FROM meeting_records WHERE id = ?', id);
  if (!rec) {
    res.status(404).json({ error: 'Meeting record not found' });
    return;
  }
  const participants = JSON.parse(String(rec.participants || '[]')) as Array<{ id: string }>;
  const hasAccess = rec.host_id === payload.userId || participants.some((p) => p.id === payload.userId);
  if (!hasAccess) {
    res.status(403).json({ error: 'Unauthorized to access this recording' });
    return;
  }

  const fileName = String(rec.recording_url || '');
  if (!fileName) {
    res.status(404).json({ error: 'Recording not available' });
    return;
  }

  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  const mime = String(rec.recording_mime || 'video/webm');
  const safeTitle = String(rec.title || 'meeting').replace(/[^a-z0-9-_]+/gi, '_');
  const ext = path.extname(fileName) || (mime.includes('mp4') ? '.mp4' : '.webm');
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', `attachment; filename="${safeTitle}_recording${ext}"`);
  }
  res.setHeader('Accept-Ranges', 'bytes');

  const fullPath = path.resolve(recordingsDir, path.basename(fileName));
  const hasDiskFile = fullPath.startsWith(path.resolve(recordingsDir)) && fs.existsSync(fullPath);

  if (hasDiskFile) {
    const stat = fs.statSync(fullPath);
    const fileSize = stat.size;
    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      if (Number.isNaN(start) || start >= fileSize || end >= fileSize) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Content-Length': chunkSize,
        'Content-Type': mime,
      });
      fs.createReadStream(fullPath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': mime,
      });
      fs.createReadStream(fullPath).pipe(res);
    }
    return;
  }

  // Fallback to persistent database recording storage (survives ephemeral server restarts)
  const dbRec = await db.get<{ data_base64: string; mime_type: string }>(
    'SELECT data_base64, mime_type FROM meeting_recordings WHERE meeting_record_id = ?',
    id
  );
  if (!dbRec?.data_base64) {
    res.status(404).json({ error: 'Recording file not found' });
    return;
  }
  const buf = Buffer.from(dbRec.data_base64, 'base64');
  const fileSize = buf.length;
  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    if (Number.isNaN(start) || start >= fileSize || end >= fileSize) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': chunkSize,
      'Content-Type': dbRec.mime_type || mime,
    });
    res.end(buf.subarray(start, end + 1));
  } else {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': dbRec.mime_type || mime,
    });
    res.end(buf);
  }
});

router.use(requireAuth);

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

export interface TranscriptSegmentInput {
  id?: string;
  speakerId?: string;
  speakerName: string;
  text: string;
  language?: string;
  timestampMs: number;
}

export interface AnalyzedMeeting {
  overview: string;
  discussionPoints: string[];
  decisions: Array<{
    id: string;
    text: string;
    participants: string[];
    timestampMs: number;
    segmentId?: string;
  }>;
  actionItems: Array<{
    id: string;
    text: string;
    assigneeName: string;
    deadline: string;
    status: 'open' | 'done';
    timestampMs?: number;
    segmentId?: string;
  }>;
  pendingQuestions: Array<{
    id: string;
    text: string;
    speakerName: string;
    timestampMs: number;
  }>;
  nextSteps: string[];
}

function extractDeadline(text: string): string {
  const m = text.match(
    /\b(today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|this week|end of day|eod|eow|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/i
  );
  return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1) : '';
}

function analyzeTranscriptDeterministic(
  segments: TranscriptSegmentInput[],
  title: string,
  participantNames: string[]
): AnalyzedMeeting {
  const clean = segments.filter((s) => s.text && s.text.trim().length > 0);
  if (clean.length === 0) {
    return {
      overview: `No spoken transcript captured yet for "${title}". Start or resume live transcription to generate meeting intelligence.`,
      discussionPoints: [],
      decisions: [],
      actionItems: [],
      pendingQuestions: [],
      nextSteps: [],
    };
  }

  const speakers = Array.from(new Set([...participantNames, ...clean.map((s) => s.speakerName)])).filter(Boolean);
  const discussionPoints = clean
    .filter((s) => s.text.trim().length >= 16)
    .slice(-8)
    .map((s) => `${s.speakerName}: ${s.text.trim()}`);

  const decisionRegex = /\b(decided|agreed|approved|finalized|confirm(?:ed)?|let's go with|we will use|will be finalized|will be completed|selected)\b/i;
  const decisions: AnalyzedMeeting['decisions'] = [];
  for (const s of clean) {
    if (decisionRegex.test(s.text)) {
      decisions.push({
        id: `dec-${uuid().slice(0, 6)}`,
        text: s.text.trim(),
        participants: [s.speakerName],
        timestampMs: s.timestampMs,
        segmentId: s.id,
      });
    }
  }

  const actionRegex = /\b(i will|i'll|we need to|need to|needs to|please|let's|let us|will complete|will share|will fix|will review|will send|will finalize|will deploy|todo|task|assign|responsible for)\b/i;
  const actionItems: AnalyzedMeeting['actionItems'] = [];
  for (const s of clean) {
    const clauses = s.text.split(/(?<=[.!?])\s+/).filter((c) => c.trim().length > 0);
    for (const clause of clauses) {
      if (actionRegex.test(clause)) {
        const mentioned = speakers.find(
          (name) => name !== s.speakerName && clause.toLowerCase().includes(name.split(' ')[0].toLowerCase())
        );
        actionItems.push({
          id: `act-${uuid().slice(0, 6)}`,
          text: clause.trim(),
          assigneeName: mentioned || s.speakerName,
          deadline: extractDeadline(clause),
          status: 'open',
          timestampMs: s.timestampMs,
          segmentId: s.id,
        });
      }
    }
  }

  const pendingQuestions: AnalyzedMeeting['pendingQuestions'] = [];
  for (let i = 0; i < clean.length; i++) {
    const s = clean[i];
    if (s.text.includes('?') || /\b(who|what|when|where|why|how|should we|can we|is it)\b/i.test(s.text)) {
      const next = clean[i + 1];
      const answered = next && next.speakerName !== s.speakerName && next.text.trim().length > 10;
      if (!answered || s.text.includes('?')) {
        pendingQuestions.push({
          id: `q-${uuid().slice(0, 6)}`,
          text: s.text.trim(),
          speakerName: s.speakerName,
          timestampMs: s.timestampMs,
        });
      }
    }
  }

  const nextSteps = actionItems
    .slice(0, 5)
    .map((a) => `${a.assigneeName}: ${a.text}${a.deadline ? ` (${a.deadline})` : ''}`);

  const overview = `Meeting "${title}" with ${speakers.join(', ')} (${clean.length} transcript segments).${
    decisions.length > 0 ? ` ${decisions.length} decision(s) recorded.` : ''
  }${actionItems.length > 0 ? ` ${actionItems.length} action item(s) identified.` : ''}`;

  return {
    overview,
    discussionPoints: discussionPoints.slice(0, 8),
    decisions: decisions.slice(0, 12),
    actionItems: actionItems.slice(0, 15),
    pendingQuestions: pendingQuestions.slice(0, 8),
    nextSteps,
  };
}

async function analyzeWithOptionalAI(
  segments: TranscriptSegmentInput[],
  title: string,
  participantNames: string[]
): Promise<AnalyzedMeeting> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || segments.length === 0) {
    return analyzeTranscriptDeterministic(segments, title, participantNames);
  }

  try {
    const transcriptText = segments
      .slice(-120)
      .map((s) => `[${new Date(s.timestampMs).toISOString()}] (${s.id || ''}) ${s.speakerName}: ${s.text}`)
      .join('\n');

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Analyze ONLY the provided meeting transcript. Never invent facts. Return JSON with keys: overview (string), discussionPoints (string[]), decisions ({text, participants: string[], timestampMs: number}[]), actionItems ({text, assigneeName, deadline, status: "open", timestampMs: number}[]), pendingQuestions ({text, speakerName, timestampMs: number}[]), nextSteps (string[]).',
          },
          {
            role: 'user',
            content: `Title: ${title}\nParticipants: ${participantNames.join(', ')}\n\nTranscript:\n${transcriptText}`,
          },
        ],
      }),
    });

    if (!resp.ok) return analyzeTranscriptDeterministic(segments, title, participantNames);
    const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const raw = data.choices?.[0]?.message?.content;
    if (!raw) return analyzeTranscriptDeterministic(segments, title, participantNames);
    const parsed = JSON.parse(raw) as Partial<AnalyzedMeeting>;
    return {
      overview: parsed.overview || analyzeTranscriptDeterministic(segments, title, participantNames).overview,
      discussionPoints: Array.isArray(parsed.discussionPoints) ? parsed.discussionPoints : [],
      decisions: Array.isArray(parsed.decisions)
        ? parsed.decisions.map((d) => ({ ...d, id: d.id || `dec-${uuid().slice(0, 6)}` }))
        : [],
      actionItems: Array.isArray(parsed.actionItems)
        ? parsed.actionItems.map((a) => ({ ...a, id: a.id || `act-${uuid().slice(0, 6)}`, status: 'open' as const }))
        : [],
      pendingQuestions: Array.isArray(parsed.pendingQuestions)
        ? parsed.pendingQuestions.map((q) => ({ ...q, id: q.id || `q-${uuid().slice(0, 6)}` }))
        : [],
      nextSteps: Array.isArray(parsed.nextSteps) ? parsed.nextSteps : [],
    };
  } catch {
    return analyzeTranscriptDeterministic(segments, title, participantNames);
  }
}

function canAccessRecord(rec: Record<string, unknown>, userId: string): boolean {
  if (String(rec.host_id) === userId) return true;
  try {
    const parts = JSON.parse(String(rec.participants || '[]')) as Array<{ id?: string; userId?: string } | string>;
    return parts.some((p) => (typeof p === 'string' ? p === userId : p.id === userId || p.userId === userId));
  } catch {
    return false;
  }
}

// Optional server-side STT chunk endpoint (uses OpenAI Whisper when OPENAI_API_KEY is configured)
router.post('/stt', audioUpload.single('audio'), async (req: AuthenticatedRequest, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Audio chunk is required' });
    return;
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    res.json({ text: '', provider: 'web-speech-fallback' });
    return;
  }

  try {
    const fd = new FormData();
    const blob = new Blob([new Uint8Array(req.file.buffer)], { type: req.file.mimetype || 'audio/webm' });
    fd.append('file', blob, req.file.originalname || 'chunk.webm');
    fd.append('model', 'whisper-1');
    if (req.body?.language) fd.append('language', String(req.body.language).split('-')[0]);

    const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: fd,
    });
    if (!r.ok) {
      res.json({ text: '', provider: 'web-speech-fallback' });
      return;
    }
    const data = (await r.json()) as { text?: string };
    res.json({ text: (data.text || '').trim(), provider: 'whisper' });
  } catch {
    res.json({ text: '', provider: 'web-speech-fallback' });
  }
});

// Live / on-demand analysis of transcript segments
router.post('/analyze', async (req: AuthenticatedRequest, res) => {
  const { title, segments, participantNames } = req.body as {
    title?: string;
    segments?: TranscriptSegmentInput[];
    participantNames?: string[];
  };

  const analyzed = await analyzeWithOptionalAI(
    Array.isArray(segments) ? segments : [],
    title || 'Connectors Meeting',
    Array.isArray(participantNames) ? participantNames : []
  );
  res.json(analyzed);
});

// Interactive Q&A grounded strictly in actual meeting transcript segments
router.post('/ask', async (req: AuthenticatedRequest, res) => {
  const { question, segments, title, participantNames } = req.body as {
    question?: string;
    segments?: TranscriptSegmentInput[];
    title?: string;
    participantNames?: string[];
  };

  const q = (question || '').trim();
  const list = Array.isArray(segments) ? segments.filter((s) => s.text?.trim()) : [];
  if (!q) {
    res.status(400).json({ error: 'Question is required' });
    return;
  }
  if (list.length === 0) {
    res.json({
      answer: 'There is no transcript recorded yet for this meeting, so I cannot answer from meeting content.',
      citations: [],
    });
    return;
  }

  // Handle "last N minutes" window
  const lastMinMatch = q.match(/last\s+(\d+)\s+min/i);
  let scoped = list;
  if (lastMinMatch) {
    const mins = Math.max(1, Number(lastMinMatch[1]));
    const latestTs = Math.max(...list.map((s) => s.timestampMs || Date.now()));
    scoped = list.filter((s) => s.timestampMs >= latestTs - mins * 60_000);
    if (scoped.length === 0) scoped = list.slice(-10);
  }

  const stopWords = new Set(['what', 'did', 'we', 'was', 'were', 'the', 'about', 'who', 'is', 'are', 'for', 'to', 'in', 'on', 'a', 'an', 'still', 'any', 'me']);
  const tokens = q
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !stopWords.has(w));

  const analyzed = analyzeTranscriptDeterministic(scoped, title || 'Meeting', participantNames || []);

  // Score transcript segments by keyword & speaker match
  const scored = scoped
    .map((s) => {
      const hay = `${s.speakerName} ${s.text}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 2;
      }
      if (/decision|decide|agreed|approved/i.test(q) && /\b(decided|agreed|approved|finalized|confirm)\b/i.test(s.text)) score += 3;
      if (/task|action|assign|responsible|todo/i.test(q) && /\b(will|need to|please|complete|fix|review|share)\b/i.test(s.text)) score += 3;
      if (/deadline|when|due|friday|tomorrow|monday/i.test(q) && extractDeadline(s.text)) score += 3;
      if (/question|unresolved|open/i.test(q) && s.text.includes('?')) score += 3;
      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.s);

  const citations = (scored.length > 0 ? scored : scoped.slice(-3)).map((s) => ({
    id: s.id || '',
    speakerName: s.speakerName,
    text: s.text,
    timestampMs: s.timestampMs,
  }));

  let answer = '';
  if (/summar|last\s+\d+\s+min/i.test(q)) {
    answer = `${analyzed.overview}\n\nKey points:\n${analyzed.discussionPoints.slice(0, 4).map((p) => `• ${p}`).join('\n')}`;
  } else if (/decision/i.test(q)) {
    answer =
      analyzed.decisions.length > 0
        ? `Decisions found in the transcript:\n${analyzed.decisions.map((d) => `• ${d.text} (${d.participants.join(', ')})`).join('\n')}`
        : 'No explicit decisions were detected in the recorded transcript.';
  } else if (/task|action|assigned to me|responsible/i.test(q)) {
    answer =
      analyzed.actionItems.length > 0
        ? `Action items from the meeting:\n${analyzed.actionItems
            .map((a) => `• ${a.assigneeName}: ${a.text}${a.deadline ? ` — ${a.deadline}` : ''}`)
            .join('\n')}`
        : 'No explicit action items were detected in the recorded transcript.';
  } else if (/question|unresolved/i.test(q)) {
    answer =
      analyzed.pendingQuestions.length > 0
        ? `Unresolved / open questions:\n${analyzed.pendingQuestions.map((pq) => `• ${pq.speakerName}: ${pq.text}`).join('\n')}`
        : 'No unresolved questions were detected in the recorded transcript.';
  } else if (scored.length > 0) {
    answer = `Based on the meeting transcript:\n${scored.map((s) => `• ${s.speakerName}: "${s.text}"`).join('\n')}`;
  } else {
    answer = 'I could not find a direct mention of that in the current meeting transcript.';
  }

  res.json({ answer, citations });
});

// Finalize & save meeting record + encrypted transcript
router.post('/finalize', async (req: AuthenticatedRequest, res) => {
  const {
    roomId,
    meetingCode,
    title,
    callType,
    isGroup,
    participants,
    startedAt,
    endedAt,
    durationSeconds,
    segments,
    consentList,
    retentionDays,
    hasRecording,
  } = req.body as {
    roomId?: string;
    meetingCode?: string;
    title?: string;
    callType?: 'audio' | 'video';
    isGroup?: boolean;
    participants?: Array<{ id: string; name: string }>;
    startedAt?: string;
    endedAt?: string;
    durationSeconds?: number;
    segments?: TranscriptSegmentInput[];
    consentList?: Array<{ userId: string; name: string; consentedAt: string }>;
    retentionDays?: number;
    hasRecording?: boolean;
  };

  const rId = roomId || meetingCode || `room-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();
  const partList = Array.isArray(participants) && participants.length > 0 ? participants : [{ id: req.userId!, name: 'Host' }];
  const segList = Array.isArray(segments) ? segments.filter((s) => s.text?.trim()) : [];
  const analyzed = await analyzeWithOptionalAI(
    segList,
    title || 'Connectors Meeting',
    partList.map((p) => p.name)
  );

  try {
    const startMs = startedAt ? new Date(startedAt).getTime() : Date.now();
    const endMs = endedAt ? new Date(endedAt).getTime() : Date.now();
    const computedDurationSec =
      typeof durationSeconds === 'number' && durationSeconds > 0
        ? Math.round(durationSeconds)
        : Math.max(0, Math.round((endMs - startMs) / 1000));
    const recordingStatus = hasRecording ? 'processing' : 'none';
    const transcriptStatus = segList.length > 0 ? 'ready' : 'none';

    // Reuse existing record for same roomId if already finalized by another participant
    const existing = await db.get<{
      id: string;
      host_id: string;
      transcript_status?: string;
      recording_status?: string;
    }>('SELECT id, host_id, transcript_status, recording_status FROM meeting_records WHERE room_id = ?', rId);
    const recordId = existing?.id || `mrec-${uuid().slice(0, 8)}`;

    if (existing) {
      const nextTranscriptStatus = transcriptStatus !== 'none' ? transcriptStatus : String(existing.transcript_status || 'none');
      const nextRecordingStatus =
        recordingStatus === 'processing' && (!existing.recording_status || existing.recording_status === 'none')
          ? 'processing'
          : String(existing.recording_status || 'none');

      await db.run(
        `UPDATE meeting_records SET
          ended_at = ?, duration_seconds = ?, overview = ?, discussion_points = ?,
          decisions = ?, action_items = ?, pending_questions = ?, next_steps = ?,
          transcript_status = ?, recording_status = ?, updated_at = ?
         WHERE id = ?`,
        endedAt || now,
        computedDurationSec,
        analyzed.overview,
        JSON.stringify(analyzed.discussionPoints),
        JSON.stringify(analyzed.decisions),
        JSON.stringify(analyzed.actionItems),
        JSON.stringify(analyzed.pendingQuestions),
        JSON.stringify(analyzed.nextSteps),
        nextTranscriptStatus,
        nextRecordingStatus,
        now,
        recordId
      );
    } else {
      await db.run(
        `INSERT INTO meeting_records
         (id, room_id, meeting_code, title, call_type, is_group, host_id, participants, started_at, ended_at, duration_seconds,
          overview, discussion_points, decisions, action_items, pending_questions, next_steps, retention_days, transcription_consent,
          recording_status, transcript_status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        recordId,
        rId,
        meetingCode || '',
        title || 'Connectors Meeting',
        callType || 'audio',
        isGroup ? 1 : 0,
        req.userId!,
        JSON.stringify(partList),
        startedAt || now,
        endedAt || now,
        computedDurationSec,
        analyzed.overview,
        JSON.stringify(analyzed.discussionPoints),
        JSON.stringify(analyzed.decisions),
        JSON.stringify(analyzed.actionItems),
        JSON.stringify(analyzed.pendingQuestions),
        JSON.stringify(analyzed.nextSteps),
        retentionDays || 90,
        JSON.stringify(consentList || []),
        recordingStatus,
        transcriptStatus,
        now,
        now
      );

      for (const seg of segList) {
        await db.run(
          `INSERT INTO meeting_transcripts (id, meeting_record_id, room_id, speaker_id, speaker_name, text_encrypted, language, timestamp_ms, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          seg.id || `tr-${uuid().slice(0, 8)}`,
          recordId,
          rId,
          seg.speakerId || req.userId!,
          seg.speakerName || 'Participant',
          encryptTranscript(seg.text.trim()),
          seg.language || 'en-US',
          seg.timestampMs || Date.now(),
          now
        );
      }
    }

    res.status(201).json({ id: recordId, recordingStatus, transcriptStatus, ...analyzed });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to finalize meeting' });
  }
});

// Upload meeting recording file (audio/video) for an existing meeting record
router.post(
  '/history/:id/recording',
  (req, res, next) => {
    recordingUpload.single('recording')(req, res, (err: any) => {
      if (err) {
        res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.message || 'Recording upload failed' });
        return;
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id);
    const rec = await db.get<Record<string, unknown>>('SELECT * FROM meeting_records WHERE id = ?', id);
    if (!rec) {
      res.status(404).json({ error: 'Meeting record not found' });
      return;
    }
    if (!canAccessRecord(rec, req.userId!)) {
      res.status(403).json({ error: 'Unauthorized' });
      return;
    }
    if (!req.file) {
      await db.run("UPDATE meeting_records SET recording_status = 'failed', updated_at = ? WHERE id = ?", new Date().toISOString(), id);
      res.status(400).json({ error: 'No recording file uploaded' });
      return;
    }

    const now = new Date().toISOString();
    const mime = req.file.mimetype || 'video/webm';
    try {
      const fileBuf = fs.readFileSync(req.file.path);
      const b64 = fileBuf.toString('base64');
      await db.run('DELETE FROM meeting_recordings WHERE meeting_record_id = ?', id);
      await db.run(
        `INSERT INTO meeting_recordings (meeting_record_id, mime_type, size, data_base64, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        id,
        mime,
        req.file.size,
        b64,
        now
      );
    } catch {
      // keep disk recording even if DB persistence fails for very large files
    }

    await db.run(
      `UPDATE meeting_records SET
        recording_url = ?, recording_mime = ?, recording_size = ?, recording_status = 'ready', updated_at = ?
       WHERE id = ?`,
      req.file.filename,
      mime,
      req.file.size,
      now,
      id
    );

    res.json({
      ok: true,
      recordingUrl: `/api/meeting-ai/history/${id}/recording/stream`,
      recordingMime: req.file.mimetype || 'video/webm',
      recordingSize: req.file.size,
      recordingStatus: 'ready',
    });
  }
);

// List authorized Meeting History (with search & filters)
router.get('/history', async (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const callType = String(req.query.type || 'all').toLowerCase();

  const rows = await db.all<Record<string, unknown>>(
    'SELECT * FROM meeting_records ORDER BY started_at DESC LIMIT 100'
  );

  const authorized = rows
    .filter((r) => canAccessRecord(r, req.userId!))
    .map((r) => {
      const participants = JSON.parse(String(r.participants || '[]')) as Array<{ id: string; name: string }>;
      const actionItems = JSON.parse(String(r.action_items || '[]')) as AnalyzedMeeting['actionItems'];
      const decisions = JSON.parse(String(r.decisions || '[]')) as AnalyzedMeeting['decisions'];
      const discussionPoints = JSON.parse(String(r.discussion_points || '[]')) as string[];
      const pendingQuestions = JSON.parse(String(r.pending_questions || '[]')) as AnalyzedMeeting['pendingQuestions'];
      const nextSteps = JSON.parse(String(r.next_steps || '[]')) as string[];
      return {
        id: r.id,
        room_id: r.room_id,
        meeting_code: r.meeting_code,
        title: r.title,
        call_type: r.call_type,
        is_group: Boolean(r.is_group),
        host_id: r.host_id,
        participants,
        started_at: r.started_at,
        ended_at: r.ended_at,
        duration_seconds: Number(r.duration_seconds || 0),
        overview: r.overview,
        discussion_points: discussionPoints,
        decisions,
        action_items: actionItems,
        pending_questions: pendingQuestions,
        next_steps: nextSteps,
        retention_days: Number(r.retention_days || 90),
        recording_url: r.recording_url ? `/api/meeting-ai/history/${r.id}/recording/stream` : '',
        recording_mime: String(r.recording_mime || ''),
        recording_size: Number(r.recording_size || 0),
        recording_status: String(r.recording_status || (r.recording_url ? 'ready' : 'none')),
        transcript_status: String(r.transcript_status || 'ready'),
        transcript_edited: Boolean(r.transcript_edited),
      };
    })
    .filter((r) => {
      if (callType === 'audio' && r.call_type !== 'audio') return false;
      if (callType === 'video' && r.call_type !== 'video') return false;
      if (callType === 'actions' && r.action_items.length === 0) return false;
      if (!q) return true;
      return (
        String(r.title).toLowerCase().includes(q) ||
        String(r.overview).toLowerCase().includes(q) ||
        r.participants.some((p) => p.name.toLowerCase().includes(q)) ||
        r.action_items.some((a) => a.text.toLowerCase().includes(q)) ||
        r.decisions.some((d) => d.text.toLowerCase().includes(q))
      );
    });

  res.json({ records: authorized });
});

// Get single Meeting History detail + decrypted transcript + tasks
router.get('/history/:id', async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const rec = await db.get<Record<string, unknown>>('SELECT * FROM meeting_records WHERE id = ?', id);
  if (!rec) {
    res.status(404).json({ error: 'Meeting record not found' });
    return;
  }
  if (!canAccessRecord(rec, req.userId!)) {
    res.status(403).json({ error: 'Unauthorized to access this meeting transcript' });
    return;
  }

  const trRows = await db.all<Record<string, unknown>>(
    'SELECT * FROM meeting_transcripts WHERE meeting_record_id = ? ORDER BY timestamp_ms ASC',
    id
  );
  const tasks = await db.all<Record<string, unknown>>(
    'SELECT * FROM meeting_tasks WHERE meeting_record_id = ? ORDER BY created_at ASC',
    id
  );

  const rawParticipants = JSON.parse(String(rec.participants || '[]')) as Array<{ id: string; name: string }>;
  const enrichedParticipants = await Promise.all(
    rawParticipants.map(async (p) => {
      const u = p.id
        ? await db.get<{ avatar_url?: string; avatar_color?: string }>('SELECT avatar_url, avatar_color FROM users WHERE id = ?', p.id)
        : undefined;
      return {
        ...p,
        avatar_url: u?.avatar_url || '',
        avatar_color: u?.avatar_color || '#2B6CB0',
      };
    })
  );

  res.json({
    record: {
      ...rec,
      is_group: Boolean(rec.is_group),
      participants: enrichedParticipants,
      discussion_points: JSON.parse(String(rec.discussion_points || '[]')),
      decisions: JSON.parse(String(rec.decisions || '[]')),
      action_items: JSON.parse(String(rec.action_items || '[]')),
      pending_questions: JSON.parse(String(rec.pending_questions || '[]')),
      next_steps: JSON.parse(String(rec.next_steps || '[]')),
      recording_url: rec.recording_url ? `/api/meeting-ai/history/${id}/recording/stream` : '',
      recording_mime: String(rec.recording_mime || ''),
      recording_size: Number(rec.recording_size || 0),
      recording_status: String(rec.recording_status || (rec.recording_url ? 'ready' : 'none')),
      transcript_status: String(rec.transcript_status || (trRows.length > 0 ? 'ready' : 'none')),
      transcript_edited: Boolean(rec.transcript_edited),
    },
    transcript: trRows.map((t) => ({
      id: t.id,
      speakerId: t.speaker_id,
      speakerName: t.speaker_name,
      text: decryptTranscript(String(t.text_encrypted || '')),
      language: t.language,
      timestampMs: Number(t.timestamp_ms),
      isEdited: Boolean(t.is_edited),
    })),
    tasks,
  });
});

// Edit transcript segment text or speaker name (preserves timestamp_ms for video synchronization)
router.patch('/history/:id/transcript', async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const rec = await db.get<Record<string, unknown>>('SELECT * FROM meeting_records WHERE id = ?', id);
  if (!rec) {
    res.status(404).json({ error: 'Meeting record not found' });
    return;
  }
  if (!canAccessRecord(rec, req.userId!)) {
    res.status(403).json({ error: 'Unauthorized' });
    return;
  }

  const { updates } = req.body as {
    updates?: Array<{ id: string; text?: string; speakerName?: string }>;
  };
  if (!Array.isArray(updates) || updates.length === 0) {
    res.status(400).json({ error: 'No transcript updates provided' });
    return;
  }

  for (const upd of updates) {
    const seg = await db.get<Record<string, unknown>>(
      'SELECT * FROM meeting_transcripts WHERE id = ? AND meeting_record_id = ?',
      upd.id,
      id
    );
    if (!seg) continue;
    const origEnc = String(seg.original_text_encrypted || '') || String(seg.text_encrypted || '');
    const nextEnc = upd.text !== undefined ? encryptTranscript(upd.text.trim()) : String(seg.text_encrypted || '');
    const nextSpeaker = upd.speakerName !== undefined ? upd.speakerName.trim() || String(seg.speaker_name) : String(seg.speaker_name);
    await db.run(
      `UPDATE meeting_transcripts SET
        text_encrypted = ?, speaker_name = ?, is_edited = 1, original_text_encrypted = ?
       WHERE id = ?`,
      nextEnc,
      nextSpeaker,
      origEnc,
      upd.id
    );
  }

  await db.run('UPDATE meeting_records SET transcript_edited = 1, updated_at = ? WHERE id = ?', new Date().toISOString(), id);
  res.json({ ok: true });
});

// Retry transcription from saved recording without regenerating the recording
router.post('/history/:id/retry-transcript', async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const rec = await db.get<Record<string, unknown>>('SELECT * FROM meeting_records WHERE id = ?', id);
  if (!rec) {
    res.status(404).json({ error: 'Meeting record not found' });
    return;
  }
  if (!canAccessRecord(rec, req.userId!)) {
    res.status(403).json({ error: 'Unauthorized' });
    return;
  }

  const fileName = String(rec.recording_url || '');
  const fullPath = fileName ? path.resolve(recordingsDir, path.basename(fileName)) : '';
  if (!fileName || !fullPath || !fs.existsSync(fullPath)) {
    res.status(400).json({ error: 'No recording file available to transcribe' });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    res.status(400).json({ error: 'Server speech-to-text API key (OPENAI_API_KEY) is not configured for offline re-transcription.' });
    return;
  }

  await db.run("UPDATE meeting_records SET transcript_status = 'processing', updated_at = ? WHERE id = ?", new Date().toISOString(), id);

  try {
    const buf = fs.readFileSync(fullPath);
    const fd = new FormData();
    fd.append('file', new Blob([buf], { type: String(rec.recording_mime || 'video/webm') }), path.basename(fullPath));
    fd.append('model', 'whisper-1');
    fd.append('response_format', 'verbose_json');
    const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: fd,
    });
    if (!resp.ok) {
      await db.run("UPDATE meeting_records SET transcript_status = 'failed', updated_at = ? WHERE id = ?", new Date().toISOString(), id);
      res.status(502).json({ error: 'Speech-to-text provider returned an error' });
      return;
    }
    const data = (await resp.json()) as {
      text?: string;
      segments?: Array<{ start: number; text: string }>;
    };
    const startedMs = new Date(String(rec.started_at || Date.now())).getTime();
    const segs = Array.isArray(data.segments) && data.segments.length > 0
      ? data.segments
      : data.text
        ? [{ start: 0, text: data.text }]
        : [];

    await db.run('DELETE FROM meeting_recordings WHERE meeting_record_id = ?', id);
  await db.run('DELETE FROM meeting_transcripts WHERE meeting_record_id = ?', id);
    const now = new Date().toISOString();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (!s.text?.trim()) continue;
      await db.run(
        `INSERT INTO meeting_transcripts (id, meeting_record_id, room_id, speaker_id, speaker_name, text_encrypted, language, timestamp_ms, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `tr-${uuid().slice(0, 8)}`,
        id,
        String(rec.room_id),
        'speaker-1',
        'Speaker 1',
        encryptTranscript(s.text.trim()),
        'en-US',
        startedMs + Math.round((s.start || 0) * 1000),
        now
      );
    }
    await db.run(
      `UPDATE meeting_records SET transcript_status = ?, updated_at = ? WHERE id = ?`,
      segs.length > 0 ? 'ready' : 'none',
      now,
      id
    );
    res.json({ ok: true, count: segs.length });
  } catch {
    await db.run("UPDATE meeting_records SET transcript_status = 'failed', updated_at = ? WHERE id = ?", new Date().toISOString(), id);
    res.status(500).json({ error: 'Failed to retry transcription' });
  }
});

// Edit AI-generated summary, decisions, action items, or retention policy
router.patch('/history/:id', async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const rec = await db.get<Record<string, unknown>>('SELECT * FROM meeting_records WHERE id = ?', id);
  if (!rec) {
    res.status(404).json({ error: 'Meeting record not found' });
    return;
  }
  if (!canAccessRecord(rec, req.userId!)) {
    res.status(403).json({ error: 'Unauthorized' });
    return;
  }

  const { overview, discussion_points, decisions, action_items, pending_questions, next_steps, retention_days } = req.body as Record<string, unknown>;
  const now = new Date().toISOString();

  await db.run(
    `UPDATE meeting_records SET
      overview = ?, discussion_points = ?, decisions = ?, action_items = ?,
      pending_questions = ?, next_steps = ?, retention_days = ?, updated_at = ?
     WHERE id = ?`,
    overview !== undefined ? String(overview) : String(rec.overview || ''),
    discussion_points !== undefined ? JSON.stringify(discussion_points) : String(rec.discussion_points || '[]'),
    decisions !== undefined ? JSON.stringify(decisions) : String(rec.decisions || '[]'),
    action_items !== undefined ? JSON.stringify(action_items) : String(rec.action_items || '[]'),
    pending_questions !== undefined ? JSON.stringify(pending_questions) : String(rec.pending_questions || '[]'),
    next_steps !== undefined ? JSON.stringify(next_steps) : String(rec.next_steps || '[]'),
    retention_days !== undefined ? Number(retention_days) : Number(rec.retention_days || 90),
    now,
    id
  );

  res.json({ ok: true });
});

// Convert an action item into a persistent Connectors meeting task
router.post('/history/:id/tasks', async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const rec = await db.get<Record<string, unknown>>('SELECT * FROM meeting_records WHERE id = ?', id);
  if (!rec || !canAccessRecord(rec, req.userId!)) {
    res.status(403).json({ error: 'Unauthorized' });
    return;
  }
  const { title, assigneeId, assigneeName, dueText } = req.body as {
    title?: string;
    assigneeId?: string;
    assigneeName?: string;
    dueText?: string;
  };
  if (!title?.trim()) {
    res.status(400).json({ error: 'Task title is required' });
    return;
  }

  const taskId = `task-${uuid().slice(0, 8)}`;
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO meeting_tasks (id, meeting_record_id, title, assignee_id, assignee_name, due_text, status, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
    taskId,
    id,
    title.trim(),
    assigneeId || '',
    assigneeName || '',
    dueText || '',
    req.userId!,
    now
  );

  res.status(201).json({
    task: {
      id: taskId,
      meeting_record_id: id,
      title: title.trim(),
      assignee_id: assigneeId || '',
      assignee_name: assigneeName || '',
      due_text: dueText || '',
      status: 'open',
      created_at: now,
    },
  });
});

router.patch('/tasks/:taskId', async (req: AuthenticatedRequest, res) => {
  const taskId = String(req.params.taskId);
  const { status, title, assigneeName, dueText } = req.body as {
    status?: 'open' | 'done';
    title?: string;
    assigneeName?: string;
    dueText?: string;
  };
  const existing = await db.get<Record<string, unknown>>('SELECT * FROM meeting_tasks WHERE id = ?', taskId);
  if (!existing) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }
  await db.run(
    'UPDATE meeting_tasks SET status = ?, title = ?, assignee_name = ?, due_text = ? WHERE id = ?',
    status || String(existing.status),
    title !== undefined ? title : String(existing.title),
    assigneeName !== undefined ? assigneeName : String(existing.assignee_name || ''),
    dueText !== undefined ? dueText : String(existing.due_text || ''),
    taskId
  );
  res.json({ ok: true });
});

// Share summary with meeting participants (notifications + optional group chat post)
router.post('/history/:id/share', async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const rec = await db.get<Record<string, unknown>>('SELECT * FROM meeting_records WHERE id = ?', id);
  if (!rec || !canAccessRecord(rec, req.userId!)) {
    res.status(403).json({ error: 'Unauthorized' });
    return;
  }

  const actor = await db.get<{ name: string }>('SELECT name FROM users WHERE id = ?', req.userId!);
  const participants = JSON.parse(String(rec.participants || '[]')) as Array<{ id: string; name: string }>;
  const io = req.app.get('io');
  const now = new Date().toISOString();

  for (const p of participants) {
    if (!p.id || p.id === req.userId) continue;
    const notifId = `n-${uuid().slice(0, 8)}`;
    const body = `${actor?.name || 'A participant'} shared the AI summary for "${rec.title}"`;
    await db.run(
      `INSERT INTO notifications (id, user_id, type, title, body, link, is_read, metadata, created_at)
       VALUES (?, ?, 'meeting', 'Meeting AI Summary Shared', ?, '/meetings', 0, ?, ?)`,
      notifId,
      p.id,
      body,
      JSON.stringify({ meetingRecordId: id }),
      now
    );
    io?.to(`user:${p.id}`).emit('notification:new', {
      id: notifId,
      type: 'meeting',
      title: 'Meeting AI Summary Shared',
      body,
      created_at: now,
    });
  }

  res.json({ ok: true, sharedWith: participants.length });
});

// Delete meeting record and encrypted transcripts
router.delete('/history/:id', async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const rec = await db.get<Record<string, unknown>>('SELECT * FROM meeting_records WHERE id = ?', id);
  if (!rec) {
    res.status(404).json({ error: 'Meeting record not found' });
    return;
  }
  if (!canAccessRecord(rec, req.userId!)) {
    res.status(403).json({ error: 'Unauthorized' });
    return;
  }
  const fileName = String(rec.recording_url || '');
  if (fileName) {
    const fullPath = path.resolve(recordingsDir, path.basename(fileName));
    if (fullPath.startsWith(path.resolve(recordingsDir)) && fs.existsSync(fullPath)) {
      try {
        fs.unlinkSync(fullPath);
      } catch {}
    }
  }
  await db.run('DELETE FROM meeting_recordings WHERE meeting_record_id = ?', id);
  await db.run('DELETE FROM meeting_transcripts WHERE meeting_record_id = ?', id);
  await db.run('DELETE FROM meeting_tasks WHERE meeting_record_id = ?', id);
  await db.run('DELETE FROM meeting_records WHERE id = ?', id);
  res.json({ ok: true });
});

export default router;
