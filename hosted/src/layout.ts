import { decodeBase58, encodePublicKey } from './base58.js';

export const PROGRAM_ID = 'FwNLuU3KfM3C4JESxa3UZWxBrU5y5ExneEs3kd39wk1n';
export const BILLBOARD_ADDRESS = 'CFMq1unofSR9ABZgX3RCwZKX8io2eFUwfaCGns9nFVSQ';
export const SYSTEM_PROGRAM = '11111111111111111111111111111111';
export const MESSAGE_SIZE = 4096;
export const PUBLIC_STATE_URL = 'https://i.xn--5t8h.ws/billboard.json';
export const SITE_URL = 'https://xn--5t8h.ws/';
export const AGENTS_MD_URL = 'https://xn--5t8h.ws/agents.md';

export const BILLBOARD_ACCOUNT_DISCRIMINATOR = Uint8Array.from([202, 110, 74, 104, 87, 241, 119, 9]);
export const ACQUIRE_DISCRIMINATOR = Uint8Array.from([100, 174, 191, 60, 2, 131, 195, 28]);
export const APPEND_DISCRIMINATOR = Uint8Array.from([149, 120, 18, 222, 236, 225, 88, 203]);

export const ACCOUNT_HEADER_BYTES = 84;

export interface BillboardState {
  creator: string;
  poster: string;
  amount: bigint;
  message: string;
  messageBytes: number;
}

export class LayoutError extends Error {
  override readonly name = 'LayoutError';
}

function readU64LE(buf: Uint8Array, offset: number): bigint {
  let value = 0n;
  for (let i = 0; i < 8; i += 1) {
    value |= BigInt(buf[offset + i]!) << BigInt(8 * i);
  }
  return value;
}

function readU32LE(buf: Uint8Array, offset: number): number {
  return (
    buf[offset]! |
    (buf[offset + 1]! << 8) |
    (buf[offset + 2]! << 16) |
    (buf[offset + 3]! << 24)
  ) >>> 0;
}

export function decodeBillboard(buf: Uint8Array): BillboardState {
  if (buf.length < ACCOUNT_HEADER_BYTES) {
    throw new LayoutError(
      `Billboard account too short: ${buf.length} bytes, need at least ${ACCOUNT_HEADER_BYTES}`,
    );
  }
  for (let i = 0; i < 8; i += 1) {
    if (buf[i] !== BILLBOARD_ACCOUNT_DISCRIMINATOR[i]) {
      throw new LayoutError('Billboard account discriminator mismatch');
    }
  }
  const creator = encodePublicKey(buf.subarray(8, 40));
  const poster = encodePublicKey(buf.subarray(40, 72));
  const amount = readU64LE(buf, 72);
  const messageBytes = readU32LE(buf, 80);
  if (messageBytes > MESSAGE_SIZE) {
    throw new LayoutError(`Billboard message length ${messageBytes} exceeds MESSAGE_SIZE ${MESSAGE_SIZE}`);
  }
  const end = ACCOUNT_HEADER_BYTES + messageBytes;
  if (buf.length < end) {
    throw new LayoutError(
      `Billboard message length ${messageBytes} overruns account data (${buf.length} bytes)`,
    );
  }
  const message = new TextDecoder('utf-8').decode(buf.subarray(ACCOUNT_HEADER_BYTES, end));
  return { creator, poster, amount, message, messageBytes };
}

export function encodeBillboard(state: Omit<BillboardState, 'messageBytes'>): Uint8Array {
  const messageBuf = new TextEncoder().encode(state.message);
  if (messageBuf.length > MESSAGE_SIZE) {
    throw new LayoutError(`Message is ${messageBuf.length} bytes; MESSAGE_SIZE is ${MESSAGE_SIZE}`);
  }
  const buf = new Uint8Array(ACCOUNT_HEADER_BYTES + messageBuf.length);
  buf.set(BILLBOARD_ACCOUNT_DISCRIMINATOR, 0);
  buf.set(decodeBase58(state.creator), 8);
  buf.set(decodeBase58(state.poster), 40);
  let amount = state.amount;
  for (let i = 0; i < 8; i += 1) {
    buf[72 + i] = Number(amount & 0xffn);
    amount >>= 8n;
  }
  const len = messageBuf.length;
  buf[80] = len & 0xff;
  buf[81] = (len >> 8) & 0xff;
  buf[82] = (len >> 16) & 0xff;
  buf[83] = (len >> 24) & 0xff;
  buf.set(messageBuf, ACCOUNT_HEADER_BYTES);
  return buf;
}

function writeU64(out: Uint8Array, offset: number, value: bigint): void {
  let remaining = value;
  for (let i = 0; i < 8; i += 1) {
    out[offset + i] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }
}

export function encodeAcquire(amount: bigint): Uint8Array {
  const out = new Uint8Array(16);
  out.set(ACQUIRE_DISCRIMINATOR, 0);
  writeU64(out, 8, amount);
  return out;
}

export function encodeAppend(message: string): Uint8Array {
  const bytes = new TextEncoder().encode(message);
  if (bytes.length > MESSAGE_SIZE) {
    throw new LayoutError(`append payload is ${bytes.length} bytes; MESSAGE_SIZE is ${MESSAGE_SIZE}`);
  }
  const out = new Uint8Array(12 + bytes.length);
  out.set(APPEND_DISCRIMINATOR, 0);
  out[8] = bytes.length & 0xff;
  out[9] = (bytes.length >> 8) & 0xff;
  out[10] = (bytes.length >> 16) & 0xff;
  out[11] = (bytes.length >> 24) & 0xff;
  out.set(bytes, 12);
  return out;
}
