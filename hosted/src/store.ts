import { rateLimitSalt, type Env } from './env.js';

export const GUESTBOOK_AUTHOR_MAX = 64;
export const GUESTBOOK_NOTE_MAX = 280;
export const GUESTBOOK_LIST_LIMIT = 50;

export interface GuestbookNote {
  id: number;
  created_at: string;
  author: string;
  note: string;
}

export interface PublicStats {
  billboard_reads: number;
  history_reads: number;
  unsigned_bids: number;
  guestbook_notes: number;
}

const WRITE_WINDOW_MS = 60 * 60 * 1000;
const WRITE_LIMIT = 5;
const READ_WINDOW_MS = 60 * 1000;
const READ_LIMIT = 60;

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function clientIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
}

export async function hashClient(request: Request, env: Env): Promise<string> {
  return sha256Hex(`${rateLimitSalt(env)}:${clientIp(request)}`);
}

export async function consumeRateLimit(
  db: D1Database,
  keyHash: string,
  bucket: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): Promise<{ ok: boolean; remaining: number }> {
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const existing = await db
    .prepare('SELECT window_start, count FROM rate_limits WHERE key_hash = ? AND bucket = ?')
    .bind(keyHash, bucket)
    .first<{ window_start: number; count: number }>();

  if (!existing || existing.window_start !== windowStart) {
    await db
      .prepare(
        `INSERT INTO rate_limits (key_hash, bucket, window_start, count) VALUES (?, ?, ?, 1)
         ON CONFLICT(key_hash, bucket) DO UPDATE SET window_start = excluded.window_start, count = 1`,
      )
      .bind(keyHash, bucket, windowStart)
      .run();
    return { ok: true, remaining: limit - 1 };
  }

  if (existing.count >= limit) {
    return { ok: false, remaining: 0 };
  }

  await db
    .prepare('UPDATE rate_limits SET count = count + 1 WHERE key_hash = ? AND bucket = ?')
    .bind(keyHash, bucket)
    .run();
  return { ok: true, remaining: limit - existing.count - 1 };
}

export async function rateLimitWrite(db: D1Database, keyHash: string, now = Date.now()) {
  return consumeRateLimit(db, keyHash, 'write', WRITE_LIMIT, WRITE_WINDOW_MS, now);
}

export async function rateLimitRead(db: D1Database, keyHash: string, now = Date.now()) {
  return consumeRateLimit(db, keyHash, 'read', READ_LIMIT, READ_WINDOW_MS, now);
}

export async function incrementCounter(db: D1Database, name: keyof PublicStats): Promise<void> {
  await db.prepare('UPDATE counters SET value = value + 1 WHERE name = ?').bind(name).run();
}

export async function readStats(db: D1Database): Promise<PublicStats> {
  const rows = await db.prepare('SELECT name, value FROM counters').all<{ name: string; value: number }>();
  const stats: PublicStats = {
    billboard_reads: 0,
    history_reads: 0,
    unsigned_bids: 0,
    guestbook_notes: 0,
  };
  for (const row of rows.results ?? []) {
    if (row.name in stats) {
      stats[row.name as keyof PublicStats] = row.value;
    }
  }
  return stats;
}

export function validateGuestbookInput(author: unknown, note: unknown): { author: string; note: string } {
  if (typeof author !== 'string' || typeof note !== 'string') {
    throw new Error('author and note must be strings');
  }
  const cleanAuthor = author.trim();
  const cleanNote = note.trim();
  if (cleanAuthor.length < 1 || cleanAuthor.length > GUESTBOOK_AUTHOR_MAX) {
    throw new Error(`author must be 1 to ${GUESTBOOK_AUTHOR_MAX} characters`);
  }
  if (cleanNote.length < 1 || cleanNote.length > GUESTBOOK_NOTE_MAX) {
    throw new Error(`note must be 1 to ${GUESTBOOK_NOTE_MAX} characters`);
  }
  return { author: cleanAuthor, note: cleanNote };
}

export async function addGuestbookNote(
  db: D1Database,
  author: string,
  note: string,
  now = Date.now(),
): Promise<GuestbookNote> {
  const result = await db
    .prepare('INSERT INTO guestbook (created_at, author, note) VALUES (?, ?, ?)')
    .bind(now, author, note)
    .run();
  await incrementCounter(db, 'guestbook_notes');
  return {
    id: Number(result.meta.last_row_id ?? 0),
    created_at: new Date(now).toISOString(),
    author,
    note,
  };
}

export async function listGuestbook(db: D1Database, limit = GUESTBOOK_LIST_LIMIT): Promise<GuestbookNote[]> {
  const capped = Math.min(GUESTBOOK_LIST_LIMIT, Math.max(1, Math.trunc(limit)));
  const rows = await db
    .prepare('SELECT id, created_at, author, note FROM guestbook ORDER BY id DESC LIMIT ?')
    .bind(capped)
    .all<{ id: number; created_at: number; author: string; note: string }>();
  return (rows.results ?? []).map((row) => ({
    id: row.id,
    created_at: new Date(row.created_at).toISOString(),
    author: row.author,
    note: row.note,
  }));
}
