import { utf8Bytes } from './math.js';

export const CHUNK_BYTES = 900;
export const COMBINED_CHUNK_BYTES = 895;
const MAX_CODE_POINT_BYTES = 4;

export function chunkMessage(text: string, maxBytes: number = CHUNK_BYTES): string[] {
  if (!Number.isInteger(maxBytes) || maxBytes < MAX_CODE_POINT_BYTES) {
    throw new Error(`maxBytes must be an integer of at least ${MAX_CODE_POINT_BYTES}`);
  }
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const codePoint of text) {
    const bytes = utf8Bytes(codePoint);
    if (currentBytes + bytes > maxBytes) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }
    current += codePoint;
    currentBytes += bytes;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export function chunkForAcquire(text: string): { first: string | null; rest: string[] } {
  const [first, ...remainder] = chunkMessage(text, COMBINED_CHUNK_BYTES);
  if (first === undefined) return { first: null, rest: [] };
  return { first, rest: chunkMessage(remainder.join(''), CHUNK_BYTES) };
}
