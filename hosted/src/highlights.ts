import type { Flip } from './history.js';
import { lamportsToSol } from './math.js';

export interface ChronoFlip {
  poster: string;
  amount: bigint;
  timestampMs: number | null;
  index: number;
}

export interface DuelHighlight {
  wallets: [string, string];
  short: [string, string];
  flips: number;
  start_index: number;
  end_index: number;
  start_amount_sol: string;
  end_amount_sol: string;
  increase_sol: string;
}

export interface JumpHighlight {
  poster: string;
  short: string;
  index: number;
  from_sol: string;
  to_sol: string;
  jump_sol: string;
  jump_percent: string;
}

export interface HoldHighlight {
  poster: string;
  short: string;
  index: number;
  amount_sol: string;
  held_for_seconds: number;
  current: boolean;
}

export interface WalletRow {
  poster: string;
  short: string;
  hue: number;
  bids: number;
  highest_sol: string;
  last_sol: string;
  total_hold_seconds: number;
}

export interface ReplayHighlights {
  fiercest_duels: DuelHighlight[];
  biggest_jumps: JumpHighlight[];
  longest_holds: HoldHighlight[];
  wallets: WalletRow[];
}

export function shortAddress(address: string): string {
  if (address.length <= 10) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

/** Stable hue in 0..359 derived from the wallet address. */
export function walletHue(address: string): number {
  let hash = 2166136261;
  for (let i = 0; i < address.length; i += 1) {
    hash ^= address.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 360;
}

export function chronologicalFlips(flips: readonly Flip[]): ChronoFlip[] {
  return [...flips]
    .map((flip, index) => ({
      poster: flip.poster,
      amount: flip.amount,
      timestampMs: flip.timestampMs,
      index,
    }))
    .sort((a, b) => (a.timestampMs ?? 0) - (b.timestampMs ?? 0) || a.index - b.index)
    .map((flip, index) => ({ ...flip, index }));
}

function holdSeconds(chrono: ChronoFlip[], index: number, nowMs: number): number | null {
  const start = chrono[index]?.timestampMs;
  if (start === null || start === undefined) return null;
  const next = chrono[index + 1]?.timestampMs;
  const end = next ?? nowMs;
  return Math.max(0, Math.round((end - start) / 1000));
}

function percent(from: bigint, to: bigint): string {
  if (from === 0n) return '0';
  const scaled = ((to - from) * 10_000n) / from;
  const whole = scaled / 100n;
  const frac = scaled % 100n;
  return `${whole}.${frac.toString().padStart(2, '0')}`;
}

export function findDuels(chrono: readonly ChronoFlip[]): DuelHighlight[] {
  const duels: DuelHighlight[] = [];
  let i = 0;
  while (i < chrono.length - 1) {
    const first = chrono[i]!;
    const second = chrono[i + 1]!;
    if (first.poster === second.poster) {
      i += 1;
      continue;
    }
    const pair = new Set([first.poster, second.poster]);
    let j = i + 1;
    while (j + 1 < chrono.length) {
      const current = chrono[j]!;
      const next = chrono[j + 1]!;
      if (!pair.has(next.poster) || next.poster === current.poster) break;
      j += 1;
    }
    const flips = j - i + 1;
    if (flips >= 3) {
      const start = chrono[i]!;
      const end = chrono[j]!;
      duels.push({
        wallets: [first.poster, second.poster],
        short: [shortAddress(first.poster), shortAddress(second.poster)],
        flips,
        start_index: i,
        end_index: j,
        start_amount_sol: lamportsToSol(start.amount),
        end_amount_sol: lamportsToSol(end.amount),
        increase_sol: lamportsToSol(end.amount - start.amount),
      });
      i = j;
    } else {
      i += 1;
    }
  }
  return duels.sort((a, b) => b.flips - a.flips || Number(b.increase_sol) - Number(a.increase_sol));
}

export function computeHighlights(flips: readonly Flip[], nowMs: number): ReplayHighlights {
  const chrono = chronologicalFlips(flips);
  const jumps: JumpHighlight[] = [];
  for (let i = 1; i < chrono.length; i += 1) {
    const prev = chrono[i - 1]!;
    const current = chrono[i]!;
    const delta = current.amount - prev.amount;
    jumps.push({
      poster: current.poster,
      short: shortAddress(current.poster),
      index: i,
      from_sol: lamportsToSol(prev.amount),
      to_sol: lamportsToSol(current.amount),
      jump_sol: lamportsToSol(delta),
      jump_percent: percent(prev.amount, current.amount),
    });
  }
  jumps.sort((a, b) => {
    const left = chrono[a.index]!.amount - chrono[a.index - 1]!.amount;
    const right = chrono[b.index]!.amount - chrono[b.index - 1]!.amount;
    return left === right ? 0 : left > right ? -1 : 1;
  });

  const holds: HoldHighlight[] = [];
  for (let i = 0; i < chrono.length; i += 1) {
    const held = holdSeconds(chrono, i, nowMs);
    if (held === null) continue;
    const flip = chrono[i]!;
    holds.push({
      poster: flip.poster,
      short: shortAddress(flip.poster),
      index: i,
      amount_sol: lamportsToSol(flip.amount),
      held_for_seconds: held,
      current: i === chrono.length - 1,
    });
  }
  holds.sort((a, b) => b.held_for_seconds - a.held_for_seconds);

  const wallets = new Map<string, WalletRow & { highest: bigint; last: bigint }>();
  for (let i = 0; i < chrono.length; i += 1) {
    const flip = chrono[i]!;
    const held = holdSeconds(chrono, i, nowMs) ?? 0;
    const existing = wallets.get(flip.poster);
    if (!existing) {
      wallets.set(flip.poster, {
        poster: flip.poster,
        short: shortAddress(flip.poster),
        hue: walletHue(flip.poster),
        bids: 1,
        highest_sol: lamportsToSol(flip.amount),
        last_sol: lamportsToSol(flip.amount),
        total_hold_seconds: held,
        highest: flip.amount,
        last: flip.amount,
      });
    } else {
      existing.bids += 1;
      existing.total_hold_seconds += held;
      existing.last = flip.amount;
      existing.last_sol = lamportsToSol(flip.amount);
      if (flip.amount > existing.highest) {
        existing.highest = flip.amount;
        existing.highest_sol = lamportsToSol(flip.amount);
      }
    }
  }

  const walletRows = [...wallets.values()]
    .sort((a, b) => b.bids - a.bids || b.total_hold_seconds - a.total_hold_seconds)
    .map(({ highest: _h, last: _l, ...row }) => row);

  return {
    fiercest_duels: findDuels(chrono).slice(0, 5),
    biggest_jumps: jumps.slice(0, 5),
    longest_holds: holds.slice(0, 5),
    wallets: walletRows,
  };
}
