import { describe, expect, it } from 'vitest';

import { renderBoardSvg } from '../src/board-svg.js';
import { wrapGraphemes } from '../src/escape.js';
import { BOARD, CREATOR, POSTER } from './fixtures.js';

function state(message: string) {
  return {
    ...BOARD,
    creator: CREATOR,
    poster: POSTER,
    message,
    messageBytes: new TextEncoder().encode(message).length,
  };
}

describe('board svg', () => {
  it('escapes untrusted markup and never emits a raw tag from the message', () => {
    const svg = renderBoardSvg(state(`<script>alert(1)</script> & "quotes" 'and'`));
    expect(svg).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(svg).toContain('&amp;');
    expect(svg).not.toContain('<script>alert(1)</script>');
    expect(svg).toContain('0.1 SOL');
    expect(svg).toContain('0.101 SOL');
    expect(svg).toContain('FqtG…uuEp');
  });

  it('keeps odd unicode and truncates a long message without dropping the amounts', () => {
    const long = `${'あ'.repeat(80)} 👋\u202E ${'Z'.repeat(400)}`;
    const svg = renderBoardSvg(state(long));
    expect(svg).toContain('👋');
    expect(svg).toContain('…');
    expect(svg).toContain('Current bid');
    expect(svg).toContain('Next minimum');
    expect(svg.includes('<script')).toBe(false);

    const lines = wrapGraphemes(long, 34, 4);
    expect(lines.length).toBeLessThanOrEqual(4);
    expect(lines.at(-1)?.endsWith('…')).toBe(true);
  });

  it('rounds displayed amounts and rounds the next minimum up', () => {
    const svg = renderBoardSvg({
      ...state('hello'),
      amount: 372_336_500n,
    });
    expect(svg).toContain('0.372 SOL');
    expect(svg).toContain('0.377 SOL');
    expect(svg).not.toContain('0.3723365');
    expect(svg).not.toContain('0.376059865');
  });

  it('strips XML-illegal controls instead of interpreting them', () => {
    const svg = renderBoardSvg(state('hello\u0000\u0008world'));
    expect(svg).toContain('helloworld');
    expect(svg).not.toContain('\u0000');
  });
});
