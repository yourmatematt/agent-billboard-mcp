import { cacheGet, cacheSet } from './cache.js';
import { decodePublicKey } from './base58.js';
import type { BillboardState } from './layout.js';
import { lamportsToSol } from './math.js';

export const DEFAULT_HISTORY_LIMIT = 50;
export const MAX_HISTORY_LIMIT = 500;

export interface Flip {
  poster: string;
  amount: bigint;
  timestampMs: number | null;
  tx: string | null;
}

export interface FlipHistory {
  flips: Array<{
    poster: string;
    amount_sol: string;
    timestamp: string | null;
    tx: string | null;
    held_for_seconds: number | null;
  }>;
  summary: {
    flips: number;
    average_hold_seconds: number | null;
    current_hold_seconds: number | null;
  };
  source: 'history_url';
  matches_chain: boolean;
  fetched_at: string;
}

function asLamports(value: unknown): bigint | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return BigInt(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value);
  return null;
}

function asTimestampMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value > 100_000_000_000 ? value : value * 1000;
  }
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value)) {
    const n = Number(value);
    return n > 100_000_000_000 ? n : n * 1000;
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function parseHistoryPayload(body: unknown): Flip[] | null {
  if (!Array.isArray(body)) return null;
  const flips: Flip[] = [];
  for (const entry of body) {
    if (typeof entry !== 'object' || entry === null) return null;
    const row = entry as Record<string, unknown>;
    const poster = typeof row.poster === 'string' ? row.poster : typeof row.wallet === 'string' ? row.wallet : null;
    const amount = asLamports(row.amount);
    if (poster === null || amount === null) return null;
    try {
      decodePublicKey(poster);
    } catch {
      return null;
    }
    flips.push({
      poster,
      amount,
      timestampMs: asTimestampMs(row.timestamp),
      tx: typeof row.tx === 'string' && row.tx.length > 0 ? row.tx : null,
    });
  }
  return flips.sort((a, b) => (b.timestampMs ?? 0) - (a.timestampMs ?? 0));
}

export function historyMatchesChain(flips: readonly Flip[], current: BillboardState): boolean {
  const head = flips[0];
  if (head === undefined) return current.amount === 0n;
  return head.poster === current.poster && head.amount === current.amount;
}

function withHolds(flips: Flip[], nowMs: number, limit: number): FlipHistory['flips'] {
  const sliced = flips.slice(0, limit);
  return sliced.map((flip, i) => {
    let held: number | null = null;
    if (i > 0) {
      const newer = sliced[i - 1]!;
      if (newer.timestampMs !== null && flip.timestampMs !== null) {
        held = Math.max(0, Math.round((newer.timestampMs - flip.timestampMs) / 1000));
      }
    }
    return {
      poster: flip.poster,
      amount_sol: lamportsToSol(flip.amount),
      timestamp: flip.timestampMs === null ? null : new Date(flip.timestampMs).toISOString(),
      tx: flip.tx,
      held_for_seconds: held,
    };
  });
}

export async function loadCachedFlips(options: {
  historyUrl: string;
  cacheTtlMs: number;
  fetchImpl?: typeof fetch | undefined;
}): Promise<Flip[]> {
  const cached = cacheGet<Flip[]>('history');
  if (cached) return cached;
  const fetchImpl = options.fetchImpl ?? fetch;
  const response = await fetchImpl(options.historyUrl, {
    headers: { accept: 'application/json', 'user-agent': 'agent-billboard-hosted/0.5.1' },
  });
  if (!response.ok) {
    throw new Error(`history URL returned HTTP ${response.status}`);
  }
  const parsed = parseHistoryPayload(await response.json());
  if (parsed === null) {
    throw new Error('history URL payload is not a recognised history.json array');
  }
  cacheSet('history', parsed, options.cacheTtlMs);
  return parsed;
}

export async function loadHistory(options: {
  historyUrl: string;
  current: BillboardState;
  limit?: number | undefined;
  cacheTtlMs: number;
  fetchImpl?: typeof fetch | undefined;
  now?: Date | undefined;
}): Promise<FlipHistory> {
  const limit = Math.min(
    MAX_HISTORY_LIMIT,
    Math.max(1, Math.trunc(options.limit ?? DEFAULT_HISTORY_LIMIT)),
  );
  const now = options.now ?? new Date();
  const flips = await loadCachedFlips({
    historyUrl: options.historyUrl,
    cacheTtlMs: options.cacheTtlMs,
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
  });

  const shaped = withHolds(flips, now.getTime(), limit);
  const known = shaped.map((f) => f.held_for_seconds).filter((h): h is number => h !== null);
  const head = flips[0];
  return {
    flips: shaped,
    summary: {
      flips: shaped.length,
      average_hold_seconds:
        known.length === 0 ? null : Math.round(known.reduce((a, b) => a + b, 0) / known.length),
      current_hold_seconds:
        head?.timestampMs == null ? null : Math.max(0, Math.round((now.getTime() - head.timestampMs) / 1000)),
    },
    source: 'history_url',
    matches_chain: historyMatchesChain(flips, options.current),
    fetched_at: now.toISOString(),
  };
}
