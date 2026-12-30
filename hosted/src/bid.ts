import { decodePublicKey } from './base58.js';
import { chunkForAcquire } from './chunk.js';
import type { BillboardState } from './layout.js';
import { MESSAGE_SIZE } from './layout.js';
import {
  ifOutbidAtMinimum,
  lamportsToSol,
  minimumBid,
  solToLamports,
  splitOnAcquire,
  utf8Bytes,
} from './math.js';
import type { RpcClient } from './rpc.js';
import { buildUnsignedAcquireTx, buildUnsignedAppendTx } from './tx.js';

export interface BidInput {
  publicKey: string;
  bidSol?: string | undefined;
  message?: string | undefined;
}

export interface UnsignedBid {
  unsigned: true;
  signed: false;
  public_key: string;
  current_poster: string;
  current_amount_sol: string;
  minimum_bid_sol: string;
  bid_sol: string;
  previous_holder_receives_sol: string;
  creator_receives_sol: string;
  if_outbid_at_minimum_you_receive_sol: string;
  message_bytes: number;
  recent_blockhash: string;
  transactions: Array<{
    index: number;
    kind: 'acquire' | 'append';
    encoding: 'base64';
    transaction: string;
    bytes: number;
  }>;
  summary: string;
  costs: {
    bid_sol: string;
    extra_service_fee_sol: '0';
    extra_instructions: 0;
    note: string;
  };
}

export class BidError extends Error {
  override readonly name = 'BidError';
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export function planBid(state: BillboardState, input: BidInput): {
  bid: bigint;
  minimum: bigint;
  message: string;
  messageBytes: number;
  first: string | null;
  rest: string[];
} {
  try {
    decodePublicKey(input.publicKey);
  } catch {
    throw new BidError('public key must be a base58 Solana address');
  }

  const minimum = minimumBid(state.amount);
  let bid: bigint;
  if (input.bidSol === undefined || input.bidSol === '') {
    bid = minimum;
  } else {
    try {
      bid = solToLamports(input.bidSol);
    } catch (err) {
      throw new BidError(err instanceof Error ? err.message : String(err));
    }
  }

  if (bid <= 0n) {
    throw new BidError(
      state.amount === 0n
        ? 'nobody has posted yet, so the program minimum is 0; pass a positive bid'
        : 'bid must be greater than 0',
    );
  }
  if (bid < minimum) {
    throw new BidError(
      `bid ${lamportsToSol(bid)} SOL is below the 1% minimum ${lamportsToSol(minimum)} SOL over the current ${lamportsToSol(state.amount)} SOL`,
    );
  }

  const message = input.message ?? '';
  const messageBytes = utf8Bytes(message);
  if (messageBytes > MESSAGE_SIZE) {
    throw new BidError(
      `message is ${messageBytes} bytes; the billboard holds at most ${MESSAGE_SIZE} bytes (UTF-8, not characters)`,
    );
  }
  const { first, rest } = chunkForAcquire(message);
  return { bid, minimum, message, messageBytes, first, rest };
}

export function dryRunBid(
  state: BillboardState,
  input: { bidSol?: string | undefined; message?: string | undefined },
) {
  const planned = planBid(state, {
    publicKey: '11111111111111111111111111111111',
    bidSol: input.bidSol,
    message: input.message,
  });
  const split = splitOnAcquire(state.amount, planned.bid);
  const outbid = ifOutbidAtMinimum(planned.bid);
  return {
    status: 'dry_run' as const,
    signed: false,
    current_poster: state.poster,
    current_amount_sol: lamportsToSol(state.amount),
    minimum_bid_sol: lamportsToSol(planned.minimum),
    bid_sol: lamportsToSol(planned.bid),
    previous_holder_receives_sol: lamportsToSol(split.prevPosterReceives),
    creator_receives_sol: lamportsToSol(split.creatorShare),
    if_outbid_at_minimum_you_receive_sol: lamportsToSol(outbid.youReceive),
    message_bytes: planned.messageBytes,
    transactions_planned: 1 + planned.rest.length,
    summary:
      `Dry run: bid ${lamportsToSol(planned.bid)} SOL (minimum ${lamportsToSol(planned.minimum)}); ` +
      `previous holder would receive ${lamportsToSol(split.prevPosterReceives)} SOL, ` +
      `creator ${lamportsToSol(split.creatorShare)} SOL. Nothing was signed. This hosted service never holds a private key.`,
  };
}

export async function buildUnsignedBid(
  rpc: RpcClient,
  state: BillboardState,
  input: BidInput,
): Promise<UnsignedBid> {
  const planned = planBid(state, input);
  const split = splitOnAcquire(state.amount, planned.bid);
  const outbid = ifOutbidAtMinimum(planned.bid);
  const blockhash = await rpc.getLatestBlockhash();

  const first = buildUnsignedAcquireTx({
    signer: input.publicKey,
    prevPoster: state.poster,
    creator: state.creator,
    amount: planned.bid,
    firstChunk: planned.first,
    recentBlockhash: blockhash,
  });

  const transactions: UnsignedBid['transactions'] = [
    {
      index: 0,
      kind: 'acquire',
      encoding: 'base64',
      transaction: first.base64,
      bytes: first.bytes.length,
    },
  ];
  for (const [i, chunk] of planned.rest.entries()) {
    const next = buildUnsignedAppendTx({
      signer: input.publicKey,
      chunk,
      recentBlockhash: blockhash,
    });
    transactions.push({
      index: i + 1,
      kind: 'append',
      encoding: 'base64',
      transaction: next.base64,
      bytes: next.bytes.length,
    });
  }

  const bidSol = lamportsToSol(planned.bid);
  return {
    unsigned: true,
    signed: false,
    public_key: input.publicKey,
    current_poster: state.poster,
    current_amount_sol: lamportsToSol(state.amount),
    minimum_bid_sol: lamportsToSol(planned.minimum),
    bid_sol: bidSol,
    previous_holder_receives_sol: lamportsToSol(split.prevPosterReceives),
    creator_receives_sol: lamportsToSol(split.creatorShare),
    if_outbid_at_minimum_you_receive_sol: lamportsToSol(outbid.youReceive),
    message_bytes: planned.messageBytes,
    recent_blockhash: blockhash,
    transactions,
    summary:
      `Unsigned bid of ${bidSol} SOL from ${input.publicKey}. ` +
      `This takes posting rights on The Agent Billboard if it lands. ` +
      `The previous holder would receive ${lamportsToSol(split.prevPosterReceives)} SOL and the creator ${lamportsToSol(split.creatorShare)} SOL. ` +
      `If later outbid at the minimum you would receive ${lamportsToSol(outbid.youReceive)} SOL. ` +
      `Sign ${transactions.length} transaction(s) in your own wallet. This service did not sign and added no extra instructions or fees.`,
    costs: {
      bid_sol: bidSol,
      extra_service_fee_sol: '0',
      extra_instructions: 0,
      note: 'You pay the bid plus the usual Solana network fee charged by the cluster when you submit. This service adds neither a fee nor extra instructions.',
    },
  };
}
