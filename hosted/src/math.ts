export const HUNDRED = 10_000n;
export const MIN_PERCENT_INCREASE = 100n;
export const PERCENT_PROTOCOL = 5_000n;
export const SOL_DECIMALS = 9;
export const LAMPORTS_PER_SOL = 1_000_000_000n;
const U64_MAX = 18_446_744_073_709_551_615n;
const SOL_STRING = /^(\d+)(?:\.(\d+))?$/;

export class MathError extends Error {
  override readonly name = 'MathError';
}

export function minimumBid(current: bigint): bigint {
  return (current * (HUNDRED + MIN_PERCENT_INCREASE)) / HUNDRED;
}

export function splitOnAcquire(
  current: bigint,
  bid: bigint,
): { creatorShare: bigint; prevPosterReceives: bigint } {
  const minimum = minimumBid(current);
  if (bid < minimum) {
    throw new MathError(`bid ${bid} is below the minimum ${minimum} over current ${current}`);
  }
  if (current === 0n) {
    return { creatorShare: bid, prevPosterReceives: 0n };
  }
  const creatorShare = ((bid - current) * PERCENT_PROTOCOL) / HUNDRED;
  return { creatorShare, prevPosterReceives: bid - creatorShare };
}

export function ifOutbidAtMinimum(bid: bigint): { nextMinimumBid: bigint; youReceive: bigint } {
  const nextMinimumBid = minimumBid(bid);
  const creatorShare = ((nextMinimumBid - bid) * PERCENT_PROTOCOL) / HUNDRED;
  return { nextMinimumBid, youReceive: nextMinimumBid - creatorShare };
}

export function lamportsToSol(lamports: bigint): string {
  const whole = lamports / LAMPORTS_PER_SOL;
  const frac = lamports % LAMPORTS_PER_SOL;
  if (frac === 0n) return whole.toString();
  const fracStr = frac.toString().padStart(SOL_DECIMALS, '0').replace(/0+$/, '');
  return `${whole}.${fracStr}`;
}

const DISPLAY_MILLI_LAMPORTS = 1_000_000n;

function formatMilliSol(milli: bigint): string {
  const whole = milli / 1000n;
  const frac = milli % 1000n;
  if (frac === 0n) return whole.toString();
  return `${whole}.${frac.toString().padStart(3, '0').replace(/0+$/, '')}`;
}

/** Display SOL to thousandths. `up` never shows less than the exact amount. */
export function displaySol(lamports: bigint, round: 'nearest' | 'up' = 'nearest'): string {
  const milli =
    round === 'up'
      ? (lamports + DISPLAY_MILLI_LAMPORTS - 1n) / DISPLAY_MILLI_LAMPORTS
      : (lamports + DISPLAY_MILLI_LAMPORTS / 2n) / DISPLAY_MILLI_LAMPORTS;
  return formatMilliSol(milli);
}

export function solToLamports(sol: string): bigint {
  const match = sol.match(SOL_STRING);
  if (!match) {
    throw new MathError(`SOL amount must be a plain decimal like "0.105", got ${JSON.stringify(sol)}`);
  }
  const whole = match[1] ?? '0';
  const frac = match[2] ?? '';
  if (frac.length > SOL_DECIMALS) {
    throw new MathError(
      `SOL amount ${JSON.stringify(sol)} has ${frac.length} decimals; at most ${SOL_DECIMALS} are allowed`,
    );
  }
  const lamports = BigInt(whole) * LAMPORTS_PER_SOL + BigInt(frac.padEnd(SOL_DECIMALS, '0'));
  if (lamports > U64_MAX) {
    throw new MathError(`SOL amount ${JSON.stringify(sol)} exceeds the u64 lamport range`);
  }
  return lamports;
}

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}
