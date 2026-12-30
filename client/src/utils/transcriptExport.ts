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
