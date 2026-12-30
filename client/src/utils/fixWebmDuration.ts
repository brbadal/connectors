/**
 * Injects or updates the EBML Duration element inside a Chrome MediaRecorder WebM Blob
 * so players like Windows Media Player and VLC display total duration and seekbar progress.
 */
function readVint(bytes: Uint8Array, offset: number): { value: number; length: number; unknown: boolean } {
  const first = bytes[offset];
  let mask = 0x80;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length++;
  }
  if (length > 8) return { value: 0, length: 1, unknown: true };

  let value = first & (mask - 1);
  let allOnes = value === mask - 1;
  for (let i = 1; i < length; i++) {
    const b = bytes[offset + i];
    if (b !== 0xff) allOnes = false;
    value = value * 256 + b;
  }
  return { value, length, unknown: allOnes };
}

function readUint(bytes: Uint8Array, offset: number, length: number): number {
  let val = 0;
  for (let i = 0; i < length; i++) val = val * 256 + bytes[offset + i];
  return val;
}

export async function fixWebmDuration(blob: Blob, durationMs: number): Promise<Blob> {
  if (!blob || blob.size < 64 || !Number.isFinite(durationMs) || durationMs <= 0) return blob;
  try {
    const buf = new Uint8Array(await blob.arrayBuffer());
    // Scan first 4KB for Segment (0x18 0x53 0x80 0x67) and Info (0x15 0x49 0xA9 0x66)
    const scanLimit = Math.min(buf.length - 12, 4096);
    let infoOffset = -1;
    for (let i = 0; i < scanLimit; i++) {
      if (buf[i] === 0x15 && buf[i + 1] === 0x49 && buf[i + 2] === 0xa9 && buf[i + 3] === 0x66) {
        infoOffset = i;
        break;
      }
    }
    if (infoOffset === -1) return blob;

    const sizeOffset = infoOffset + 4;
    const infoSize = readVint(buf, sizeOffset);
    if (infoSize.unknown || infoSize.value <= 0) return blob;

    const infoDataStart = sizeOffset + infoSize.length;
    const infoDataEnd = Math.min(buf.length, infoDataStart + infoSize.value);

    // Parse Info children to find TimecodeScale (0x2A 0xD7 0xB1) and Duration (0x44 0x89)
    let timecodeScale = 1000000;
    let durationValOffset = -1;
    let durationValLen = 0;
    let pos = infoDataStart;
    while (pos + 3 < infoDataEnd) {
      if (buf[pos] === 0x2a && buf[pos + 1] === 0xd7 && buf[pos + 2] === 0xb1) {
        const s = readVint(buf, pos + 3);
        if (!s.unknown && s.value > 0 && s.value <= 8) {
          timecodeScale = readUint(buf, pos + 3 + s.length, s.value);
        }
        pos += 3 + s.length + s.value;
      } else if (buf[pos] === 0x44 && buf[pos + 1] === 0x89) {
        const s = readVint(buf, pos + 2);
        durationValOffset = pos + 2 + s.length;
        durationValLen = s.value;
        pos += 2 + s.length + s.value;
      } else {
        // Generic EBML element skip
        const idFirst = buf[pos];
        let idLen = 1;
        let m = 0x80;
        while (idLen <= 4 && (idFirst & m) === 0) {
          m >>= 1;
          idLen++;
        }
        const s = readVint(buf, pos + idLen);
        if (s.unknown || s.value < 0) break;
        pos += idLen + s.length + s.value;
      }
    }

    const scaledDuration = (durationMs * 1000000) / timecodeScale;

    // Case 1: Duration element already exists -> overwrite in place
    if (durationValOffset !== -1 && (durationValLen === 4 || durationValLen === 8)) {
      const out = new Uint8Array(buf);
      const dv = new DataView(out.buffer);
      if (durationValLen === 8) dv.setFloat64(durationValOffset, scaledDuration, false);
      else dv.setFloat32(durationValOffset, scaledDuration, false);
      return new Blob([out], { type: blob.type || 'video/webm' });
    }

    // Case 2: Insert 11-byte Duration element (0x44 0x89 0x88 + float64) at end of Info
    const newInfoSize = infoSize.value + 11;
    const maxForVintLen = Math.pow(2, 7 * infoSize.length) - 2;
    if (newInfoSize > maxForVintLen) return blob;

    const durEntry = new Uint8Array(11);
    durEntry[0] = 0x44;
    durEntry[1] = 0x89;
    durEntry[2] = 0x88; // VINT size = 8
    new DataView(durEntry.buffer).setFloat64(3, scaledDuration, false);

    const out = new Uint8Array(buf.length + 11);
    out.set(buf.subarray(0, infoDataEnd), 0);
    out.set(durEntry, infoDataEnd);
    out.set(buf.subarray(infoDataEnd), infoDataEnd + 11);

    // Update Info VINT size
    const marker = 1 << (8 - infoSize.length);
    let tmp = newInfoSize;
    for (let i = infoSize.length - 1; i >= 0; i--) {
      out[sizeOffset + i] = tmp & 0xff;
      tmp = Math.floor(tmp / 256);
    }
    out[sizeOffset] |= marker;

    return new Blob([out], { type: blob.type || 'video/webm' });
  } catch {
    return blob;
  }
}
