import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url).pathname, 'utf8');

describe('D1 migration', () => {
  it('can be applied again after the tables were created by hand', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(sql);
    db.prepare('INSERT INTO guestbook (created_at, author, note) VALUES (?, ?, ?)').run(1, 'hand', 'kept');
    db.prepare("UPDATE counters SET value = 7 WHERE name = 'billboard_reads'").run();

    db.exec(sql);

    const note = db.prepare('SELECT author, note FROM guestbook').get() as { author: string; note: string };
    const reads = db.prepare("SELECT value FROM counters WHERE name = 'billboard_reads'").get() as {
      value: number;
    };
    expect(note).toEqual({ author: 'hand', note: 'kept' });
    expect(reads.value).toBe(7);
  });
});
