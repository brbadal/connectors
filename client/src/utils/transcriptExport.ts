import { fixWebmDuration } from './fixWebmDuration';

export interface ExportTranscriptMeta {
  title: string;
  startedAt: string;
  durationSeconds: number;
  participants: Array<{ name: string }>;
}

export interface ExportTranscriptSegment {
  speakerName: string;
  text: string;
  timestampMs: number;
}

const formatDuration = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
};

const formatDateTime12 = (iso: string) =>
  new Date(iso).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

const formatTime12WithSec = (ms: number) =>
  new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

const formatSrtTime = (totalSec: number, sep: ',' | '.'): string => {
  const clamped = Math.max(0, totalSec);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.floor((clamped - Math.floor(clamped)) * 1000);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}${sep}${String(ms).padStart(3, '0')}`;
};

const safeFileBase = (title: string) => (title || 'meeting').replace(/[^a-z0-9-_]+/gi, '_');

const triggerBlobDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};

export function exportTranscriptTxt(meta: ExportTranscriptMeta, segments: ExportTranscriptSegment[]) {
  const header = [
    `Meeting: ${meta.title}`,
    `Date: ${formatDateTime12(meta.startedAt)}`,
    `Duration: ${formatDuration(meta.durationSeconds)}`,
    `Participants: ${meta.participants.map((p) => p.name).join(', ')}`,
    '',
    '--- Transcript ---',
    '',
  ].join('\n');

  const body = segments
    .map((s) => `${formatTime12WithSec(s.timestampMs)} – ${s.speakerName}\n${s.text}`)
    .join('\n\n');

  triggerBlobDownload(new Blob([header + body], { type: 'text/plain;charset=utf-8' }), `${safeFileBase(meta.title)}_transcript.txt`);
}

export function exportTranscriptVtt(meta: ExportTranscriptMeta, segments: ExportTranscriptSegment[]) {
  const startMs = new Date(meta.startedAt).getTime();
  const blocks = segments.map((s, idx) => {
    const startSec = Math.max(0, (s.timestampMs - startMs) / 1000);
    const nextSec = idx + 1 < segments.length ? Math.max(startSec + 1, (segments[idx + 1].timestampMs - startMs) / 1000) : startSec + 4;
    return `${formatSrtTime(startSec, '.')} --> ${formatSrtTime(nextSec, '.')}\n<v ${s.speakerName}>${s.text}`;
  });
  const content = `WEBVTT\nKind: captions\nNOTE ${meta.title} (${formatDateTime12(meta.startedAt)})\n\n${blocks.join('\n\n')}\n`;
  triggerBlobDownload(new Blob([content], { type: 'text/vtt;charset=utf-8' }), `${safeFileBase(meta.title)}_transcript.vtt`);
}

export function exportTranscriptSrt(meta: ExportTranscriptMeta, segments: ExportTranscriptSegment[]) {
  const startMs = new Date(meta.startedAt).getTime();
  const blocks = segments.map((s, idx) => {
    const startSec = Math.max(0, (s.timestampMs - startMs) / 1000);
    const nextSec = idx + 1 < segments.length ? Math.max(startSec + 1, (segments[idx + 1].timestampMs - startMs) / 1000) : startSec + 4;
    return `${idx + 1}\n${formatSrtTime(startSec, ',')} --> ${formatSrtTime(nextSec, ',')}\n${s.speakerName}: ${s.text}`;
  });
  triggerBlobDownload(new Blob([blocks.join('\n\n') + '\n'], { type: 'application/x-subrip;charset=utf-8' }), `${safeFileBase(meta.title)}_transcript.srt`);
}

// Minimal CRC32 + STORE ZIP builder for valid native .docx export without external dependencies
const crcTable = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const crc = crc32(e.data);
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, e.data.length, true);
    lv.setUint32(22, e.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);
    localParts.push(localHeader, e.data);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, e.data.length, true);
    cv.setUint32(24, e.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + e.data.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + 22);
  let pos = 0;
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

const xmlEscape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function exportTranscriptDocx(meta: ExportTranscriptMeta, segments: ExportTranscriptSegment[]) {
  const enc = new TextEncoder();
  const paragraphs = [
    `<w:p><w:r><w:rPr><w:b/><w:sz w:val="32"/><w:color w:val="2B6CB0"/></w:rPr><w:t>${xmlEscape(meta.title)}</w:t></w:r></w:p>`,
    `<w:p><w:r><w:rPr><w:color w:val="475569"/><w:sz w:val="20"/></w:rPr><w:t>${xmlEscape(`Date: ${formatDateTime12(meta.startedAt)}  |  Duration: ${formatDuration(meta.durationSeconds)}`)}</w:t></w:r></w:p>`,
    `<w:p><w:r><w:rPr><w:color w:val="475569"/><w:sz w:val="20"/></w:rPr><w:t>${xmlEscape(`Participants: ${meta.participants.map((p) => p.name).join(', ')}`)}</w:t></w:r></w:p>`,
    `<w:p/>`,
    ...segments.flatMap((s) => [
      `<w:p><w:r><w:rPr><w:b/><w:color w:val="1E293B"/><w:sz w:val="20"/></w:rPr><w:t>${xmlEscape(`${formatTime12WithSec(s.timestampMs)} – ${s.speakerName}`)}</w:t></w:r></w:p>`,
      `<w:p><w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t>${xmlEscape(s.text)}</w:t></w:r></w:p>`,
    ]),
  ].join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr/></w:body></w:document>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const zipBytes = buildZip([
    { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
    { name: '_rels/.rels', data: enc.encode(rels) },
    { name: 'word/document.xml', data: enc.encode(documentXml) },
  ]);

  triggerBlobDownload(
    new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }),
    `${safeFileBase(meta.title)}_transcript.docx`
  );
}

// Pure-TS minimal PDF 1.4 generator with line wrapping & pagination
export function exportTranscriptPdf(meta: ExportTranscriptMeta, segments: ExportTranscriptSegment[]) {
  const safePdfText = (s: string) =>
    s
      .replace(/[^\x20-\x7E]/g, '?')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

  const wrap = (text: string, maxChars = 84): string[] => {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > maxChars) {
        if (cur) lines.push(cur);
        cur = w;
      } else {
        cur = (cur + ' ' + w).trim();
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  };

  const lines: Array<{ text: string; bold?: boolean; gap?: number }> = [
    { text: meta.title, bold: true, gap: 6 },
    { text: `Date: ${formatDateTime12(meta.startedAt)} | Duration: ${formatDuration(meta.durationSeconds)}` },
    { text: `Participants: ${meta.participants.map((p) => p.name).join(', ')}`, gap: 10 },
  ];

  for (const s of segments) {
    lines.push({ text: `${formatTime12WithSec(s.timestampMs)} - ${s.speakerName}`, bold: true });
    for (const wl of wrap(s.text)) lines.push({ text: wl });
    lines.push({ text: '', gap: 4 });
  }

  const pages: string[][] = [[]];
  let y = 750;
  for (const l of lines) {
    if (y < 60) {
      pages.push([]);
      y = 750;
    }
    const font = l.bold ? '/F2' : '/F1';
    const size = l.bold && l === lines[0] ? 14 : 10;
    pages[pages.length - 1].push(`BT ${font} ${size} Tf 50 ${y} Td (${safePdfText(l.text)}) Tj ET`);
    y -= 14 + (l.gap || 0);
  }

  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj(''); // placeholder 1
  const pagesId = addObj(''); // placeholder 2
  const f1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const f2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  const pageIds: number[] = [];
  for (const pLines of pages) {
    const stream = pLines.join('\n');
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;

  triggerBlobDownload(new Blob([pdf], { type: 'application/pdf' }), `${safeFileBase(meta.title)}_transcript.pdf`);
}

export async function exportInteractiveMeetingPackage(
  meta: ExportTranscriptMeta & { overview?: string; discussionPoints?: string[]; decisions?: string[]; actionItems?: string[] },
  recordingStreamUrl: string | null,
  isAudioOnly: boolean,
  recordingMime: string,
  segments: ExportTranscriptSegment[]
) {
  let mediaDataUrl = '';
  if (recordingStreamUrl) {
    const resp = await fetch(recordingStreamUrl);
    if (resp.ok) {
      const blob = await resp.blob();
      mediaDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to encode recording'));
        reader.readAsDataURL(blob);
      });
    }
  }

  const startMs = new Date(meta.startedAt).getTime();
  const payload = JSON.stringify({
    title: meta.title,
    dateLabel: formatDateTime12(meta.startedAt),
    durationSeconds: meta.durationSeconds,
    participants: meta.participants.map((p) => p.name),
    isAudioOnly,
    recordingMime: recordingMime || 'video/webm',
    mediaDataUrl,
    overview: meta.overview || '',
    discussionPoints: meta.discussionPoints || [],
    decisions: meta.decisions || [],
    actionItems: meta.actionItems || [],
    segments: segments.map((s) => ({
      speakerName: s.speakerName,
      text: s.text,
      timeLabel: formatTime12WithSec(s.timestampMs),
      offsetSec: Math.max(0, (s.timestampMs - startMs) / 1000),
    })),
  }).replace(/<\//g, '<\\/');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${xmlEscape(meta.title)} — Connectors Recording & Transcript</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #F1F5F9; color: #0F172A; height: 100vh; display: flex; flex-direction: column; }
  header { background: #fff; border-bottom: 1px solid #E2E8F0; padding: 12px 20px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
  header h1 { margin: 0; font-size: 16px; font-weight: 800; }
  .meta { font-size: 12px; color: #64748B; margin-top: 3px; }
  .split { flex: 1; min-height: 0; display: flex; flex-direction: row; }
  .left { flex: 0 0 65%; background: #0F172A; color: #F8FAFC; display: flex; flex-direction: column; justify-content: space-between; min-width: 0; }
  .stage { flex: 1; display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 12px; }
  video { width: 100%; height: 100%; object-fit: contain; }
  .audio-card { text-align: center; color: #CBD5E1; }
  .audio-icon { width: 68px; height: 68px; border-radius: 50%; background: rgba(43,108,176,0.25); display: inline-flex; align-items: center; justify-content: center; font-size: 28px; margin-bottom: 10px; }
  .controls { padding: 10px 16px; background: rgba(15,23,42,0.96); border-top: 1px solid rgba(255,255,255,0.1); display: flex; flex-direction: column; gap: 8px; }
  .controls-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .btn { border: 0; border-radius: 6px; padding: 6px 11px; font-size: 12.5px; font-weight: 600; cursor: pointer; background: #2B6CB0; color: #fff; }
  .btn-ghost { background: rgba(255,255,255,0.12); color: #fff; }
  select { background: #1E293B; color: #fff; border: 1px solid rgba(255,255,255,0.2); border-radius: 6px; padding: 4px 8px; font-size: 12px; }
  .right { flex: 1; background: #fff; border-left: 1px solid #E2E8F0; display: flex; flex-direction: column; min-width: 0; }
  .tabs { padding: 10px 14px; border-bottom: 1px solid #E2E8F0; display: flex; gap: 8px; }
  .tab { border: 1px solid #CBD5E1; background: #F8FAFC; color: #334155; border-radius: 6px; padding: 5px 10px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .tab.active { background: #2B6CB0; color: #fff; border-color: #2B6CB0; }
  .search-wrap { padding: 10px 14px; border-bottom: 1px solid #E2E8F0; }
  .search-wrap input { width: 100%; padding: 7px 10px; border: 1px solid #CBD5E1; border-radius: 6px; font-size: 12.5px; }
  .list { flex: 1; overflow-y: auto; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
  .seg { padding: 9px 11px; border-radius: 8px; background: #F8FAFC; border-left: 3px solid #2B6CB0; cursor: pointer; }
  .seg.active { background: rgba(43,108,176,0.14); }
  .seg-head { font-size: 11.5px; font-weight: 700; color: #2B6CB0; margin-bottom: 3px; }
  .seg-head span { color: #64748B; font-weight: 500; margin-left: 6px; }
  .seg-text { font-size: 13px; line-height: 1.45; }
  @media (max-width: 860px) { .split { flex-direction: column; overflow-y: auto; } .left { flex: none; min-height: 260px; } .right { flex: none; min-height: 360px; border-left: 0; border-top: 1px solid #E2E8F0; } }
</style>
</head>
<body>
<header>
  <div>
    <h1 id="m-title"></h1>
    <div class="meta" id="m-meta"></div>
  </div>
</header>
<div class="split">
  <div class="left">
    <div class="stage" id="stage"></div>
    <div class="controls" id="controls" style="display:none">
      <input type="range" id="seek" min="0" max="100" step="0.1" value="0" style="width:100%;accent-color:#2B6CB0;cursor:pointer" />
      <div class="controls-row">
        <div style="display:flex;align-items:center;gap:10px">
          <button class="btn" id="play-btn">Play</button>
          <span id="time-lbl" style="font-size:12px;font-variant-numeric:tabular-nums">00:00 / 00:00</span>
        </div>
        <select id="speed">
          <option value="0.5">0.5x</option><option value="0.75">0.75x</option><option value="1" selected>1x</option>
          <option value="1.25">1.25x</option><option value="1.5">1.5x</option><option value="2">2x</option>
        </select>
      </div>
    </div>
  </div>
  <div class="right">
    <div class="tabs">
      <button class="tab active" id="tab-tr">Transcript</button>
      <button class="tab" id="tab-sum">AI Summary</button>
    </div>
    <div class="search-wrap" id="search-wrap"><input id="search" placeholder="Search transcript..." /></div>
    <div class="list" id="list"></div>
  </div>
</div>
<script>
const DATA = ${payload};
document.getElementById('m-title').textContent = DATA.title;
document.getElementById('m-meta').textContent = DATA.dateLabel + ' • ' + Math.floor(DATA.durationSeconds/60) + 'm ' + (DATA.durationSeconds%60) + 's • ' + DATA.participants.join(', ');
const fmt = (s) => { if (!isFinite(s) || s < 0) return '00:00'; const t = Math.floor(s); return String(Math.floor(t/60)).padStart(2,'0') + ':' + String(t%60).padStart(2,'0'); };
const stage = document.getElementById('stage');
let media = null;
if (DATA.mediaDataUrl) {
  media = document.createElement('video');
  media.src = DATA.mediaDataUrl;
  if (DATA.isAudioOnly) {
    media.style.display = 'none';
    const card = document.createElement('div');
    card.className = 'audio-card';
    card.innerHTML = '<div class="audio-icon">🎙️</div><div style="font-weight:700;font-size:15px">Audio Meeting Recording</div><div style="font-size:12px;color:#94A3B8;margin-top:4px">Click Play or click any transcript sentence to jump</div>';
    stage.appendChild(card);
  }
  stage.appendChild(media);
  document.getElementById('controls').style.display = 'flex';
} else {
  stage.innerHTML = '<div style="color:#94A3B8;font-size:13px">No recording attached.</div>';
}
const seek = document.getElementById('seek');
const playBtn = document.getElementById('play-btn');
const timeLbl = document.getElementById('time-lbl');
const speedSel = document.getElementById('speed');
let totalDur = DATA.durationSeconds || 0;
let activeIdx = -1;
const renderTranscript = () => {
  const q = (document.getElementById('search').value || '').trim().toLowerCase();
  const list = document.getElementById('list');
  list.innerHTML = '';
  DATA.segments.forEach((s, idx) => {
    if (q && !s.text.toLowerCase().includes(q) && !s.speakerName.toLowerCase().includes(q)) return;
    const div = document.createElement('div');
    div.className = 'seg' + (idx === activeIdx ? ' active' : '');
    div.dataset.idx = idx;
    div.innerHTML = '<div class="seg-head">' + s.speakerName + '<span>' + s.timeLabel + '</span></div><div class="seg-text"></div>';
    div.querySelector('.seg-text').textContent = s.text;
    div.onclick = () => { if (media) { media.currentTime = s.offsetSec; media.play(); } };
    list.appendChild(div);
  });
};
const renderSummary = () => {
  const list = document.getElementById('list');
  list.innerHTML = '<div style="font-size:13px;line-height:1.55"><strong>Overview</strong><p style="color:#475569">' + (DATA.overview || 'None') + '</p></div>';
};
document.getElementById('tab-tr').onclick = () => { document.getElementById('tab-tr').classList.add('active'); document.getElementById('tab-sum').classList.remove('active'); document.getElementById('search-wrap').style.display='block'; renderTranscript(); };
document.getElementById('tab-sum').onclick = () => { document.getElementById('tab-sum').classList.add('active'); document.getElementById('tab-tr').classList.remove('active'); document.getElementById('search-wrap').style.display='none'; renderSummary(); };
document.getElementById('search').oninput = renderTranscript;
if (media) {
  const updateDur = () => { totalDur = isFinite(media.duration) ? media.duration : (DATA.durationSeconds || 0); seek.max = totalDur || 100; timeLbl.textContent = fmt(media.currentTime) + ' / ' + fmt(totalDur); };
  media.onloadedmetadata = updateDur; media.ondurationchange = updateDur;
  media.onplay = () => { playBtn.textContent = 'Pause'; };
  media.onpause = () => { playBtn.textContent = 'Play'; };
  media.ontimeupdate = () => {
    const t = media.currentTime; seek.value = t; timeLbl.textContent = fmt(t) + ' / ' + fmt(totalDur);
    let next = -1;
    for (let i = 0; i < DATA.segments.length; i++) {
      const a = DATA.segments[i].offsetSec;
      const b = i + 1 < DATA.segments.length ? DATA.segments[i+1].offsetSec : Infinity;
      if (t >= a && t < b) { next = i; break; }
    }
    if (next !== -1 && next !== activeIdx) {
      activeIdx = next;
      document.querySelectorAll('.seg').forEach((el) => el.classList.toggle('active', Number(el.dataset.idx) === activeIdx));
      const curEl = document.querySelector('.seg.active');
      if (curEl) curEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };
  playBtn.onclick = () => { if (media.paused) media.play(); else media.pause(); };
  seek.oninput = () => { media.currentTime = Number(seek.value); };
  speedSel.onchange = () => { media.playbackRate = Number(speedSel.value); };
}
renderTranscript();
</script>
</body>
</html>`;

  triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${safeFileBase(meta.title)}_recording_transcript.html`);
}

export async function exportVideoWithTranscriptWebm(
  meta: ExportTranscriptMeta,
  recordingStreamUrl: string,
  segments: ExportTranscriptSegment[],
  onProgress?: (pct: number) => void
): Promise<void> {
  const resp = await fetch(recordingStreamUrl);
  if (!resp.ok) throw new Error('Failed to fetch recording');
  const rawBlob = await resp.blob();
  const objUrl = URL.createObjectURL(rawBlob);

  const video = document.createElement('video');
  video.src = objUrl;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('Could not load recording video'));
  });

  const canvas = document.createElement('canvas');
  canvas.width = 1920;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const startMs = new Date(meta.startedAt).getTime();
  const segs = segments.map((s) => ({
    speakerName: s.speakerName,
    text: s.text,
    timeLabel: formatTime12WithSec(s.timestampMs),
    offsetSec: Math.max(0, (s.timestampMs - startMs) / 1000),
  }));

  const wrapLines = (text: string, maxWidth: number): string[] => {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  };

  const outStream = canvas.captureStream(24);
  let audioCtx: AudioContext | null = null;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      const src = audioCtx.createMediaElementSource(video);
      const dest = audioCtx.createMediaStreamDestination();
      // Connect only to MediaStreamDestination (not audioCtx.destination) so rendering is silent on speakers
      src.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => outStream.addTrack(t));
    }
  } catch {
    video.muted = true;
  }

  const chunks: Blob[] = [];
  const preferredMime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) =>
    MediaRecorder.isTypeSupported(m)
  );
  const recorder = new MediaRecorder(outStream, {
    ...(preferredMime ? { mimeType: preferredMime } : {}),
    audioBitsPerSecond: 128000,
    videoBitsPerSecond: 4500000,
  });
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const totalDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Math.max(meta.durationSeconds, 1);
  let rafId = 0;

  const drawFrame = () => {
    const t = video.currentTime;
    if (onProgress) onProgress(Math.min(99, Math.round((t / totalDur) * 100)));

    // Left 65% (1248px): Full HD Video stage
    const leftW = 1248;
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, leftW, canvas.height);

    if (video.videoWidth > 0 && video.videoHeight > 0) {
      const scale = Math.min(leftW / video.videoWidth, canvas.height / video.videoHeight);
      const dw = video.videoWidth * scale;
      const dh = video.videoHeight * scale;
      ctx.drawImage(video, (leftW - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    }

    // Right 35% (672px): Crisp Full HD Synchronized Transcript panel
    const rightX = leftW;
    const rightW = canvas.width - leftW;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(rightX, 0, rightW, canvas.height);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(rightX, 0, 2, canvas.height);

    // Transcript header
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(rightX + 2, 0, rightW - 2, 80);
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 24px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Transcript (${segs.length})`, rightX + 26, 40);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(rightX + 2, 80, rightW - 2, 2);

    // Find active segment
    let activeIdx = 0;
    for (let i = 0; i < segs.length; i++) {
      const a = segs[i].offsetSec;
      const b = i + 1 < segs.length ? segs[i + 1].offsetSec : Infinity;
      if (t >= a && t < b) {
        activeIdx = i;
        break;
      }
    }

    // Render window of segments starting near activeIdx so active entry stays visible
    const startIdx = Math.max(0, activeIdx - 2);
    let curY = 102;
    for (let i = startIdx; i < segs.length && curY < canvas.height - 28; i++) {
      const s = segs[i];
      const isAct = i === activeIdx;
      ctx.font = '400 21px sans-serif';
      const lines = wrapLines(s.text, rightW - 90);
      const cardH = 64 + lines.length * 30 + 18;

      ctx.save();
      ctx.fillStyle = isAct ? '#DBEAFE' : '#F1F5F9';
      ctx.strokeStyle = isAct ? '#60A5FA' : '#E2E8F0';
      ctx.lineWidth = isAct ? 2 : 1.5;
      ctx.beginPath();
      ctx.roundRect(rightX + 22, curY, rightW - 44, cardH, 14);
      ctx.fill();
      ctx.stroke();

      // Left accent bar
      ctx.fillStyle = isAct ? '#2B6CB0' : '#94A3B8';
      ctx.fillRect(rightX + 22, curY + 10, 6, cardH - 20);

      // Speaker avatar circle + initials
      const ax = rightX + 52;
      const ay = curY + 32;
      ctx.fillStyle = '#2B6CB0';
      ctx.beginPath();
      ctx.arc(ax, ay, 16, 0, Math.PI * 2);
      ctx.fill();
      const initials = s.speakerName
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0].toUpperCase())
        .join('') || 'U';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials, ax, ay);

      // Speaker name & timestamp
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1E40AF';
      ctx.font = '700 18px sans-serif';
      ctx.fillText(s.speakerName, rightX + 78, ay);
      const nameW = ctx.measureText(s.speakerName).width;
      ctx.fillStyle = '#64748B';
      ctx.font = '500 17px sans-serif';
      ctx.fillText(s.timeLabel, rightX + 90 + nameW, ay);

      // Spoken text
      ctx.fillStyle = '#0F172A';
      ctx.font = '400 21px sans-serif';
      lines.forEach((ln, li) => {
        ctx.fillText(ln, rightX + 40, curY + 68 + li * 30);
      });
      ctx.restore();

      curY += cardH + 14;
    }

    if (!video.paused && !video.ended) {
      rafId = requestAnimationFrame(drawFrame);
    }
  };

  let renderElapsedMs = Math.round(totalDur * 1000);
  await new Promise<void>((resolve) => {
    const t0 = performance.now();
    recorder.onstop = () => {
      renderElapsedMs = Math.max(renderElapsedMs, Math.round(performance.now() - t0));
      resolve();
    };
    video.onended = () => {
      cancelAnimationFrame(rafId);
      if (recorder.state === 'recording') recorder.stop();
    };
    recorder.start(500);
    void video.play().then(() => {
      rafId = requestAnimationFrame(drawFrame);
    });
  });

  URL.revokeObjectURL(objUrl);
  if (audioCtx) {
    try {
      await audioCtx.close();
    } catch {}
  }
  if (onProgress) onProgress(100);
  const rawOut = new Blob(chunks, { type: 'video/webm' });
  const fixedOut = await fixWebmDuration(rawOut, Math.round(totalDur * 1000));
  triggerBlobDownload(fixedOut, `${safeFileBase(meta.title)}_with_transcript.webm`);
}
