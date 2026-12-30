/** Minimal in-memory D1 stand-in for unit tests. */

interface NoteRow {
  id: number;
  created_at: number;
  author: string;
  note: string;
}

interface RateRow {
  key_hash: string;
  bucket: string;
  window_start: number;
  count: number;
}

export class MemoryD1 {
  notes: NoteRow[] = [];
  counters = new Map<string, number>([
    ['billboard_reads', 0],
    ['history_reads', 0],
    ['unsigned_bids', 0],
    ['guestbook_notes', 0],
  ]);
  rates = new Map<string, RateRow>();
  nextId = 1;
  statements: string[] = [];

  prepare(sql: string) {
    this.statements.push(sql);
    return new MemoryStatement(this, sql);
  }
}

class MemoryStatement {
  private values: unknown[] = [];
  constructor(
    private readonly db: MemoryD1,
    private readonly sql: string,
  ) {}

  bind(...values: unknown[]) {
    this.values = values;
    return this;
  }

  async first<T>(): Promise<T | null> {
    if (this.sql.includes('FROM rate_limits')) {
      const key = `${this.values[0]}:${this.values[1]}`;
      const row = this.db.rates.get(key);
      return (row ?? null) as T | null;
    }
    return null;
  }

  async all<T>(): Promise<{ results: T[] }> {
    if (this.sql.includes('FROM counters')) {
      return {
        results: [...this.db.counters.entries()].map(([name, value]) => ({ name, value })) as T[],
      };
    }
    if (this.sql.includes('FROM guestbook')) {
      const limit = Number(this.values[0] ?? 50);
      const results = [...this.db.notes]
        .sort((a, b) => b.id - a.id)
        .slice(0, limit)
        .map((row) => ({ ...row })) as T[];
      return { results };
    }
    return { results: [] };
  }

  async run(): Promise<{ meta: { last_row_id: number } }> {
    if (this.sql.startsWith('INSERT INTO guestbook')) {
      const row: NoteRow = {
        id: this.db.nextId,
        created_at: Number(this.values[0]),
        author: String(this.values[1]),
        note: String(this.values[2]),
      };
      this.db.nextId += 1;
      this.db.notes.push(row);
      return { meta: { last_row_id: row.id } };
    }
    if (this.sql.startsWith('UPDATE counters')) {
      const name = String(this.values[0]);
      this.db.counters.set(name, (this.db.counters.get(name) ?? 0) + 1);
      return { meta: { last_row_id: 0 } };
    }
    if (this.sql.includes('INSERT INTO rate_limits')) {
      const key = `${this.values[0]}:${this.values[1]}`;
      this.db.rates.set(key, {
        key_hash: String(this.values[0]),
        bucket: String(this.values[1]),
        window_start: Number(this.values[2]),
        count: 1,
      });
      return { meta: { last_row_id: 0 } };
    }
    if (this.sql.startsWith('UPDATE rate_limits')) {
      const key = `${this.values[0]}:${this.values[1]}`;
      const row = this.db.rates.get(key);
      if (row) row.count += 1;
      return { meta: { last_row_id: 0 } };
    }
    return { meta: { last_row_id: 0 } };
  }
}
