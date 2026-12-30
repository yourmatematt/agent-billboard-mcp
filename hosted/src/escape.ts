/** Escape text for HTML and SVG. Board messages are untrusted and must never be interpreted. */
export function escapeMarkup(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function escapeHtml(text: string): string {
  return escapeMarkup(text);
}

export function escapeXml(text: string): string {
  return escapeMarkup(text);
}

/** JSON that is safe to drop inside a HTML script tag. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026');
}

/**
 * Strip XML-illegal controls from untrusted board text.
 * Newlines and tabs become spaces so SVG/HTML layout stays predictable.
 */
export function sanitizeUntrustedText(input: string): string {
  let out = '';
  for (const char of input) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 0x09 || code === 0x0a || code === 0x0d) {
      out += ' ';
      continue;
    }
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0xfffe || code === 0xffff) {
      continue;
    }
    out += char;
  }
  return out;
}

export function graphemes(text: string): string[] {
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((part) => part.segment);
  }
  return [...text];
}

export function wrapGraphemes(text: string, maxPerLine: number, maxLines: number): string[] {
  const cleaned = sanitizeUntrustedText(text).replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) return ['(empty message)'];
  const units = graphemes(cleaned);
  const lines: string[] = [];
  let current = '';
  let currentLen = 0;

  const flush = () => {
    if (current.length > 0) {
      lines.push(current);
      current = '';
      currentLen = 0;
    }
  };

  for (const unit of units) {
    if (lines.length >= maxLines) break;
    const isSpace = unit === ' ';
    if (currentLen === 0 && isSpace) continue;
    if (currentLen + 1 > maxPerLine) {
      flush();
      if (lines.length >= maxLines) break;
      if (isSpace) continue;
    }
    current += unit;
    currentLen += 1;
  }
  if (lines.length < maxLines) flush();

  const consumed = lines.join('').replaceAll(' ', '').length;
  const total = units.filter((unit) => unit !== ' ').length;
  if (consumed < total && lines.length > 0) {
    const last = lines[lines.length - 1] ?? '';
    const trimmed = graphemes(last);
    const clipped = trimmed.slice(0, Math.max(1, maxPerLine - 1)).join('').trimEnd();
    lines[lines.length - 1] = `${clipped}…`;
  }
  return lines.length > 0 ? lines : ['(empty message)'];
}
