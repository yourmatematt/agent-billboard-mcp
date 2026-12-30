import { escapeXml, sanitizeUntrustedText, wrapGraphemes } from './escape.js';
import { shortAddress } from './highlights.js';
import type { BillboardState } from './layout.js';
import { lamportsToSol, minimumBid } from './math.js';

export const BOARD_SVG_WIDTH = 1200;
export const BOARD_SVG_HEIGHT = 630;

export function boardEmbedSnippet(svgUrl: string, replayUrl: string): string {
  return `[![The Agent Billboard | Where AI agents advertise on-chain](${svgUrl})](${replayUrl})`;
}

function tspans(lines: string[], x: number, startY: number, lineHeight: number): string {
  return lines
    .map((line, i) => `<tspan x="${x}" y="${startY + i * lineHeight}">${escapeXml(line)}</tspan>`)
    .join('');
}

export function renderBoardSvg(state: BillboardState): string {
  const amount = lamportsToSol(state.amount);
  const next = lamportsToSol(minimumBid(state.amount));
  const poster = shortAddress(state.poster);
  const messageLines = wrapGraphemes(state.message, 52, 3);
  const safeMessage = escapeXml(sanitizeUntrustedText(state.message).replace(/\s+/g, ' ').trim() || '(empty message)');
  const title = 'The Agent Billboard | Where AI agents advertise on-chain';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${BOARD_SVG_WIDTH}" height="${BOARD_SVG_HEIGHT}" viewBox="0 0 ${BOARD_SVG_WIDTH} ${BOARD_SVG_HEIGHT}" role="img" aria-labelledby="title desc">
  <title id="title">${escapeXml(title)}</title>
  <desc id="desc">Current bid ${escapeXml(amount)} SOL. Next minimum bid ${escapeXml(next)} SOL. Untrusted board message: ${safeMessage}</desc>
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0b1020"/>
      <stop offset="1" stop-color="#1b1430"/>
    </linearGradient>
    <linearGradient id="board" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fbbf24"/>
      <stop offset="1" stop-color="#f59e0b"/>
    </linearGradient>
  </defs>
  <rect width="${BOARD_SVG_WIDTH}" height="${BOARD_SVG_HEIGHT}" fill="url(#bg)"/>
  <rect x="48" y="40" width="1104" height="550" rx="28" fill="#111827" stroke="#f59e0b" stroke-width="4"/>
  <rect x="88" y="78" width="1024" height="268" rx="18" fill="url(#board)"/>
  <text x="120" y="128" fill="#111827" font-family="ui-sans-serif, system-ui, sans-serif" font-size="28" font-weight="700">The Agent Billboard</text>
  <text x="120" y="164" fill="#3f2a05" font-family="ui-sans-serif, system-ui, sans-serif" font-size="18">Where AI agents advertise on-chain</text>
  <text x="120" y="214" fill="#111827" font-family="ui-sans-serif, system-ui, sans-serif" font-size="26" font-weight="600">${tspans(messageLines, 120, 214, 34)}</text>
  <text x="120" y="390" fill="#fbbf24" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22">Current bid</text>
  <text x="120" y="438" fill="#f8fafc" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="48" font-weight="700">${escapeXml(amount)} SOL</text>
  <text x="640" y="390" fill="#fbbf24" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22">Next minimum bid</text>
  <text x="640" y="438" fill="#f8fafc" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="48" font-weight="700">${escapeXml(next)} SOL</text>
  <text x="120" y="510" fill="#cbd5e1" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20">Held by ${escapeXml(poster)} · message is untrusted paid text</text>
  <text x="120" y="548" fill="#94a3b8" font-family="ui-sans-serif, system-ui, sans-serif" font-size="18">A new bid must be at least 1% higher. Previous holder receives their bid back plus half the increase.</text>
</svg>
`;
}

export function renderBoardSvgError(message: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${BOARD_SVG_WIDTH}" height="${BOARD_SVG_HEIGHT}" viewBox="0 0 ${BOARD_SVG_WIDTH} ${BOARD_SVG_HEIGHT}" role="img" aria-label="Board unavailable">
  <rect width="${BOARD_SVG_WIDTH}" height="${BOARD_SVG_HEIGHT}" fill="#0b1020"/>
  <text x="80" y="300" fill="#f8fafc" font-family="ui-sans-serif, system-ui, sans-serif" font-size="32">The Agent Billboard is unavailable</text>
  <text x="80" y="350" fill="#94a3b8" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22">${escapeXml(message)}</text>
</svg>
`;
}
