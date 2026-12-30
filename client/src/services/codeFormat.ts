export function detectCodeLanguage(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;

  const lines = text.split('\n');
  const isMultiLine = lines.length >= 2;

  // JSON
  if ((text.startsWith('{') && text.endsWith('}')) || (text.startsWith('[') && text.endsWith(']'))) {
    try {
      JSON.parse(text);
      return 'json';
    } catch {
      // not strict JSON, check CSS/JS below
    }
  }

  // HTML / XML (require document/snippet structure, not prose mentioning <h1> or <button>)
  const htmlTagLines = (text.match(/^\s*<[a-zA-Z/!]/gm) || []).length;
  if (
    /^<!DOCTYPE\s+html/i.test(text) ||
    /^\s*<[a-zA-Z][\w-]*[\s\S]*<\/[a-zA-Z][\w-]*>\s*$/.test(text) ||
    /^\s*<[a-zA-Z][\w-]*[^>]*\/>\s*$/.test(text) ||
    (isMultiLine && htmlTagLines >= 2)
  ) {
    return 'html';
  }

  // SCSS / CSS
  if (
    (/[@$][a-zA-Z_-]+/.test(text) && /[{};]/.test(text)) ||
    (/([.#]?[a-zA-Z_-][\w\s,>.:*#[\]="'-]*)\s*\{[\s\S]*:[^{}]+;[\s\S]*\}/.test(text))
  ) {
    return /\$[a-zA-Z_-]+:|@mixin|@include|@use|&\./.test(text) ? 'scss' : 'css';
  }

  // SQL
  if (/^\s*(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE)\b/i.test(text) && isMultiLine) {
    return 'sql';
  }

  // Python
  if (/^\s*(def\s+\w+\s*\(|class\s+\w+|from\s+\w+\s+import|import\s+\w+)/m.test(text) && isMultiLine) {
    return 'python';
  }

  // TypeScript / JavaScript (require word boundary + real JS/TS syntax so English words like "Bullet Proofing" never match)
  if (
    /\b(const|let|var|function|import|export|interface|type)\s+[a-zA-Z_$][\w$]*/.test(text) &&
    (/[;{}()=>]/.test(text) || /^\s*(import|export|const|let|var|function|interface|type)\s+/m.test(text))
  ) {
    return /:\s*(string|number|boolean|Record<|React\.FC)|interface\s+\w+/.test(text) ? 'typescript' : 'javascript';
  }

  // Generic multi-line code heuristic (require actual code blocks/semicolons, never plain notes or URL lists)
  if (
    isMultiLine &&
    !/https?:\/\//i.test(text) &&
    (/[{}]\s*$/m.test(text) || (text.match(/;\s*$/gm) || []).length >= 2) &&
    /[=<>(){};:]/.test(text)
  ) {
    return 'code';
  }

  return null;
}

export interface MessageSegment {
  kind: 'text' | 'code';
  content: string;
  lang?: string;
}

export function splitMessageSegments(content: string): MessageSegment[] {
  if (!content) return [];
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
  const segments: MessageSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', content: content.slice(lastIndex, match.index) });
    }
    segments.push({
      kind: 'code',
      lang: (match[1] || 'code').toUpperCase(),
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < content.length) {
    segments.push({ kind: 'text', content: content.slice(lastIndex) });
  }

  return segments;
}

export function applyTextWrap(
  text: string,
  selStart: number,
  selEnd: number,
  prefix: string,
  suffix = prefix,
  placeholder = 'text'
): { nextText: string; nextCursorStart: number; nextCursorEnd: number } {
  const selected = text.slice(selStart, selEnd);
  const inner = selected || placeholder;
  const wrapped = `${prefix}${inner}${suffix}`;
  const nextText = text.slice(0, selStart) + wrapped + text.slice(selEnd);
  return {
    nextText,
    nextCursorStart: selStart + prefix.length,
    nextCursorEnd: selStart + prefix.length + inner.length,
  };
}
