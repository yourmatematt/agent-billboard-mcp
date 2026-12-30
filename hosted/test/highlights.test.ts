import { describe, expect, it } from 'vitest';

import { computeHighlights, findDuels, chronologicalFlips, shortAddress, walletHue } from '../src/highlights.js';
import type { Flip } from '../src/history.js';

const A = '6dHCv4oJ1qkA2wsEUnR6N7BnE5iY9c3QeFVz491Jnf5j';
const B = '2KtvVQQ8pM4wXGovnJke1KKN5Mb1UUA1ereLS2bKXrgh';
const C = 'FqtGBK8cXpRh2sX8JaUpPoTadmgkBznrb8Ajz6LeuuEp';

function flip(poster: string, amount: bigint, timestampMs: number): Flip {
  return { poster, amount, timestampMs, tx: null };
}

describe('replay highlights', () => {
  it('shortens wallets and keeps a stable colour hue', () => {
    expect(shortAddress(A)).toBe('6dHC…nf5j');
    expect(walletHue(A)).toBe(walletHue(A));
    expect(walletHue(A)).not.toBe(walletHue(B));
  });

  it('finds alternating duels, biggest jumps, longest holds and wallet totals from real-shaped flips', () => {
    const newestFirst: Flip[] = [
      flip(C, 120_000_000n, 5_000),
      flip(B, 110_000_000n, 4_000),
      flip(A, 105_000_000n, 3_000),
      flip(B, 102_000_000n, 2_000),
      flip(A, 100_000_000n, 1_000),
    ];
    const chrono = chronologicalFlips(newestFirst);
    expect(chrono.map((row) => row.poster)).toEqual([A, B, A, B, C]);

    const duels = findDuels(chrono);
    expect(duels[0]?.flips).toBe(4);
    expect(duels[0]?.short).toEqual(['6dHC…nf5j', '2Ktv…Xrgh']);

    const highlights = computeHighlights(newestFirst, 15_000);
    expect(highlights.fiercest_duels[0]?.flips).toBe(4);
    expect(highlights.biggest_jumps[0]?.jump_sol).toBe('0.01');
    expect(highlights.biggest_jumps[0]?.poster).toBe(C);
    expect(highlights.longest_holds[0]?.current).toBe(true);
    expect(highlights.longest_holds[0]?.held_for_seconds).toBe(10);
    expect(highlights.wallets.find((row) => row.poster === A)?.bids).toBe(2);
    expect(highlights.wallets.find((row) => row.poster === B)?.bids).toBe(2);
    expect(highlights.wallets[0]?.short.includes('…')).toBe(true);
  });
});
