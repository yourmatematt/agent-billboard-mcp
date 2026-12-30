const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const INDEX = new Map<string, number>([...ALPHABET].map((ch, i) => [ch, i]));

export function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros += 1;
  if (zeros === bytes.length) return '1'.repeat(zeros);

  const digits = [0];
  for (let i = zeros; i < bytes.length; i += 1) {
    let carry = bytes[i]!;
    for (let j = 0; j < digits.length; j += 1) {
      const value = digits[j]! * 256 + carry;
      digits[j] = value % 58;
      carry = (value / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }

  let out = '1'.repeat(zeros);
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    out += ALPHABET[digits[i]!]!;
  }
  return out;
}

export function decodeBase58(text: string): Uint8Array {
  if (text.length === 0) return new Uint8Array();
  let zeros = 0;
  while (zeros < text.length && text[zeros] === '1') zeros += 1;

  const bytes = [0];
  for (let i = zeros; i < text.length; i += 1) {
    const value = INDEX.get(text[i]!);
    if (value === undefined) {
      throw new Error(`invalid base58 character: ${text[i]}`);
    }
    let carry = value;
    for (let j = 0; j < bytes.length; j += 1) {
      const next = bytes[j]! * 58 + carry;
      bytes[j] = next & 0xff;
      carry = next >> 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  // A value of zero leaves the initial `[0]` digit unused; leading `1`s already
  // account for those zero bytes.
  const payload = bytes.length === 1 && bytes[0] === 0 ? [] : bytes;
  const out = new Uint8Array(zeros + payload.length);
  for (let i = 0; i < payload.length; i += 1) {
    out[out.length - 1 - i] = payload[i]!;
  }
  return out;
}

export function decodePublicKey(text: string): Uint8Array {
  const bytes = decodeBase58(text);
  if (bytes.length !== 32) {
    throw new Error(`public key must decode to 32 bytes, got ${bytes.length}`);
  }
  return bytes;
}

export function encodePublicKey(bytes: Uint8Array): string {
  if (bytes.length !== 32) {
    throw new Error(`public key must be 32 bytes, got ${bytes.length}`);
  }
  return encodeBase58(bytes);
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}
