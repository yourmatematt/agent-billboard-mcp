/**
 * Minimal unsigned legacy Solana transaction builder.
 *
 * The hosted service never holds a private key. Transactions are serialised
 * with a 64-byte zero signature placeholder so a wallet can sign them.
 * No compute-budget, priority-fee or other extra instructions are added.
 */
import { decodeBase58, decodePublicKey, encodeBase58 } from './base58.js';
import {
  BILLBOARD_ADDRESS,
  PROGRAM_ID,
  SYSTEM_PROGRAM,
  encodeAcquire,
  encodeAppend,
} from './layout.js';

export interface AccountMeta {
  pubkey: string;
  isSigner: boolean;
  isWritable: boolean;
}

export interface Instruction {
  programId: string;
  keys: AccountMeta[];
  data: Uint8Array;
}

function encodeCompactU16(value: number): Uint8Array {
  const out: number[] = [];
  let remaining = value;
  while (true) {
    let elem = remaining & 0x7f;
    remaining >>= 7;
    if (remaining === 0) {
      out.push(elem);
      break;
    }
    out.push(elem | 0x80);
  }
  return Uint8Array.from(out);
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function accountIndex(keys: string[], pubkey: string): number {
  const index = keys.indexOf(pubkey);
  if (index < 0) throw new Error(`account ${pubkey} missing from transaction`);
  return index;
}

/** Compile a legacy message. Fee payer is the first signer. */
export function compileLegacyMessage(
  feePayer: string,
  recentBlockhash: string,
  instructions: Instruction[],
): Uint8Array {
  decodePublicKey(feePayer);
  const hash = decodeBase58(recentBlockhash);
  if (hash.length !== 32) {
    throw new Error('recent blockhash must decode to 32 bytes');
  }

  const metas = new Map<string, AccountMeta>();
  const upsert = (meta: AccountMeta) => {
    const existing = metas.get(meta.pubkey);
    if (!existing) {
      metas.set(meta.pubkey, { ...meta });
      return;
    }
    existing.isSigner = existing.isSigner || meta.isSigner;
    existing.isWritable = existing.isWritable || meta.isWritable;
  };

  upsert({ pubkey: feePayer, isSigner: true, isWritable: true });
  for (const ix of instructions) {
    for (const key of ix.keys) upsert(key);
    upsert({ pubkey: ix.programId, isSigner: false, isWritable: false });
  }

  const ordered = [...metas.values()].sort((a, b) => {
    const rank = (m: AccountMeta) => {
      if (m.pubkey === feePayer) return 0;
      if (m.isSigner && m.isWritable) return 1;
      if (m.isSigner) return 2;
      if (m.isWritable) return 3;
      return 4;
    };
    return rank(a) - rank(b);
  });

  const numRequiredSignatures = ordered.filter((m) => m.isSigner).length;
  const numReadonlySigned = ordered.filter((m) => m.isSigner && !m.isWritable).length;
  const numReadonlyUnsigned = ordered.filter((m) => !m.isSigner && !m.isWritable).length;
  const pubkeys = ordered.map((m) => m.pubkey);

  const parts: Uint8Array[] = [
    Uint8Array.from([numRequiredSignatures, numReadonlySigned, numReadonlyUnsigned]),
    encodeCompactU16(ordered.length),
  ];
  for (const key of ordered) {
    parts.push(decodePublicKey(key.pubkey));
  }
  parts.push(hash);
  parts.push(encodeCompactU16(instructions.length));
  for (const ix of instructions) {
    parts.push(Uint8Array.from([accountIndex(pubkeys, ix.programId)]));
    parts.push(encodeCompactU16(ix.keys.length));
    parts.push(Uint8Array.from(ix.keys.map((key) => accountIndex(pubkeys, key.pubkey))));
    parts.push(encodeCompactU16(ix.data.length));
    parts.push(ix.data);
  }
  return concat(parts);
}

export function serializeUnsignedTransaction(message: Uint8Array, signatureCount = 1): Uint8Array {
  const signatures = new Uint8Array(signatureCount * 64);
  return concat([encodeCompactU16(signatureCount), signatures, message]);
}

export function acquireInstruction(
  signer: string,
  prevPoster: string,
  creator: string,
  amount: bigint,
): Instruction {
  return {
    programId: PROGRAM_ID,
    keys: [
      { pubkey: BILLBOARD_ADDRESS, isSigner: false, isWritable: true },
      { pubkey: prevPoster, isSigner: false, isWritable: true },
      { pubkey: creator, isSigner: false, isWritable: true },
      { pubkey: signer, isSigner: true, isWritable: true },
      { pubkey: SYSTEM_PROGRAM, isSigner: false, isWritable: false },
    ],
    data: encodeAcquire(amount),
  };
}

export function appendInstruction(signer: string, message: string): Instruction {
  return {
    programId: PROGRAM_ID,
    keys: [
      { pubkey: BILLBOARD_ADDRESS, isSigner: false, isWritable: true },
      { pubkey: signer, isSigner: true, isWritable: true },
      { pubkey: SYSTEM_PROGRAM, isSigner: false, isWritable: false },
    ],
    data: encodeAppend(message),
  };
}

export function buildUnsignedAcquireTx(options: {
  signer: string;
  prevPoster: string;
  creator: string;
  amount: bigint;
  firstChunk: string | null;
  recentBlockhash: string;
}): { bytes: Uint8Array; base64: string } {
  const instructions = [
    acquireInstruction(options.signer, options.prevPoster, options.creator, options.amount),
  ];
  if (options.firstChunk !== null) {
    instructions.push(appendInstruction(options.signer, options.firstChunk));
  }
  const message = compileLegacyMessage(options.signer, options.recentBlockhash, instructions);
  const bytes = serializeUnsignedTransaction(message, 1);
  return { bytes, base64: bytesToBase64(bytes) };
}

export function buildUnsignedAppendTx(options: {
  signer: string;
  chunk: string;
  recentBlockhash: string;
}): { bytes: Uint8Array; base64: string } {
  const message = compileLegacyMessage(options.signer, options.recentBlockhash, [
    appendInstruction(options.signer, options.chunk),
  ]);
  const bytes = serializeUnsignedTransaction(message, 1);
  return { bytes, base64: bytesToBase64(bytes) };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export function shortVecLength(bytes: Uint8Array, offset: number): { value: number; size: number } {
  let value = 0;
  let size = 0;
  while (true) {
    const elem = bytes[offset + size]!;
    value |= (elem & 0x7f) << (size * 7);
    size += 1;
    if ((elem & 0x80) === 0) break;
  }
  return { value, size };
}

export { encodeBase58 };
