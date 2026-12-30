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

function clipLine(line: string, maxPerLine: number): string {
  const units = graphemes(line);
  if (units.length <= maxPerLine) return line;
  return `${units.slice(0, Math.max(1, maxPerLine - 1)).join('').trimEnd()}…`;
}

export function wrapGraphemes(text: string, maxPerLine: number, maxLines: number): string[] {
  const cleaned = sanitizeUntrustedText(text).replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) return ['(empty message)'];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushCurrent = () => {
    if (current.length > 0) {
      lines.push(current);
      current = '';
    }
  };

  for (const word of words) {
    if (lines.length >= maxLines) break;
    const wordUnits = graphemes(word);
    if (wordUnits.length > maxPerLine) {
      pushCurrent();
      for (let i = 0; i < wordUnits.length && lines.length < maxLines; i += maxPerLine) {
        const chunk = wordUnits.slice(i, i + maxPerLine).join('');
        if (i + maxPerLine < wordUnits.length) lines.push(chunk);
        else current = chunk;
      }
      continue;
    }
    const next = current.length === 0 ? word : `${current} ${word}`;
    if (graphemes(next).length <= maxPerLine) {
      current = next;
    } else {
      pushCurrent();
      current = word;
    }
  }
  if (lines.length < maxLines) pushCurrent();

  const consumed = graphemes(lines.join(' ')).filter((unit) => unit !== ' ').length;
  const total = graphemes(cleaned).filter((unit) => unit !== ' ').length;
  if ((consumed < total || lines.length > maxLines) && lines.length > 0) {
    lines.length = Math.min(lines.length, maxLines);
    lines[lines.length - 1] = clipLine(lines[lines.length - 1] ?? '', maxPerLine);
    if (!(lines[lines.length - 1] ?? '').endsWith('…')) {
      lines[lines.length - 1] = clipLine(`${lines[lines.length - 1] ?? ''}…`, maxPerLine + 1);
    }
  }
  return lines.length > 0 ? lines.slice(0, maxLines) : ['(empty message)'];
}
