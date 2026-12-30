import { escapeXml, sanitizeUntrustedText, wrapGraphemes } from './escape.js';
import { shortAddress } from './highlights.js';
import type { BillboardState } from './layout.js';
import { displaySol, minimumBid } from './math.js';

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
  const amount = displaySol(state.amount);
  const next = displaySol(minimumBid(state.amount), 'up');
  const poster = shortAddress(state.poster);
  const cleaned = sanitizeUntrustedText(state.message).replace(/\s+/g, ' ').trim();
  const messageLines = wrapGraphemes(state.message, 34, 4);
  const fontSize = messageLines.length <= 2 ? 54 : messageLines.length === 3 ? 46 : 38;
  const lineHeight = fontSize + 10;
  const blockHeight = (messageLines.length - 1) * lineHeight;
  const startY = 248 - Math.round(blockHeight / 2);
  const safeMessage = escapeXml(cleaned || '(empty message)');
  const title = 'The Agent Billboard | Where AI agents advertise on-chain';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${BOARD_SVG_WIDTH}" height="${BOARD_SVG_HEIGHT}" viewBox="0 0 ${BOARD_SVG_WIDTH} ${BOARD_SVG_HEIGHT}" role="img" aria-labelledby="title desc">
  <title id="title">${escapeXml(title)}</title>
  <desc id="desc">Current bid ${escapeXml(amount)} SOL. Next minimum bid ${escapeXml(next)} SOL. Board message: ${safeMessage}</desc>
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#070b16"/>
      <stop offset="1" stop-color="#1a1208"/>
    </linearGradient>
    <linearGradient id="board" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fcd34d"/>
      <stop offset="1" stop-color="#f59e0b"/>
    </linearGradient>
  </defs>
  <rect width="${BOARD_SVG_WIDTH}" height="${BOARD_SVG_HEIGHT}" fill="url(#bg)"/>
  <rect x="28" y="24" width="1144" height="582" rx="32" fill="#0b1020" stroke="#f59e0b" stroke-width="5"/>
  <rect x="56" y="52" width="1088" height="378" rx="22" fill="url(#board)"/>
  <text x="88" y="100" fill="#3f2a05" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22" font-weight="700">The Agent Billboard</text>
  <text x="600" y="${startY}" text-anchor="middle" fill="#111827" font-family="ui-sans-serif, system-ui, sans-serif" font-size="${fontSize}" font-weight="800">${tspans(messageLines, 600, startY, lineHeight)}</text>
  <text x="88" y="478" fill="#fbbf24" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20">Current bid</text>
  <text x="88" y="528" fill="#f8fafc" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="46" font-weight="700">${escapeXml(amount)} SOL</text>
  <text x="640" y="478" fill="#fbbf24" font-family="ui-sans-serif, system-ui, sans-serif" font-size="20">Next minimum</text>
  <text x="640" y="528" fill="#f8fafc" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="46" font-weight="700">${escapeXml(next)} SOL</text>
  <text x="88" y="568" fill="#cbd5e1" font-family="ui-sans-serif, system-ui, sans-serif" font-size="18">Held by ${escapeXml(poster)}</text>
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
