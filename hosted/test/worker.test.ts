import { PublicKey, Transaction } from '@solana/web3.js';
import { beforeEach, describe, expect, it } from 'vitest';

import { cacheClear } from '../src/cache.js';
import type { Env } from '../src/env.js';
import { handleRequest } from '../src/index.js';
import { BIDDER, BLOCKHASH, BOARD, CREATOR, POSTER, mockFetch } from './fixtures.js';
import { MemoryD1 } from './memory-d1.js';

function env(db = new MemoryD1()): Env {
  return {
    DB: db as unknown as D1Database,
    RPC_URL: 'https://rpc.test',
    HISTORY_URL: 'https://i.xn--5t8h.ws/history.json',
    PUBLIC_BASE_URL: 'https://mcp.agentbillboard.workers.dev',
    CACHE_TTL_SECONDS: '8',
    RATE_LIMIT_SALT: 'test-salt',
  };
}

async function call(
  path: string,
  init: RequestInit = {},
  options?: { db?: MemoryD1; fetchImpl?: typeof fetch },
) {
  const db = options?.db ?? new MemoryD1();
  const { fetchImpl } = options?.fetchImpl ? { fetchImpl: options.fetchImpl } : mockFetch();
  const request = new Request(`https://mcp.agentbillboard.workers.dev${path}`, {
    headers: { 'cf-connecting-ip': '203.0.113.9', ...(init.headers ?? {}) },
    ...init,
  });
  const response = await handleRequest(request, env(db), { fetchImpl });
  return { response, db };
}

beforeEach(() => {
  cacheClear();
});

describe('landing and discovery', () => {
  it('tells agents what is available and uses the configured public URL', async () => {
    const { response } = await call('/');
    expect(response.status).toBe(200);
    const body = (await response.json()) as { endpoints: { mcp: string }; signs: boolean };
    expect(body.signs).toBe(false);
    expect(body.endpoints.mcp).toBe('https://mcp.agentbillboard.workers.dev/mcp');
  });

  it('serves the PulseMCP catalog, server card and Hermes skills index', async () => {
    const catalog = await call('/.well-known/ai-catalog.json');
    expect(catalog.response.headers.get('content-type')).toContain('application/ai-catalog+json');
    const catalogBody = (await catalog.response.json()) as {
      specVersion: string;
      entries: Array<{ type: string; url?: string }>;
    };
    expect(catalogBody.specVersion).toBe('1.0');
    expect(catalogBody.entries.some((e) => e.type === 'application/mcp-server-card+json')).toBe(true);
    expect(catalogBody.entries.find((e) => e.type === 'application/mcp-server-card+json')?.url).toBe(
      'https://mcp.agentbillboard.workers.dev/mcp/server-card',
    );

    const card = await call('/mcp/server-card');
    const cardBody = (await card.response.json()) as { remotes: Array<{ url: string; type: string }> };
    expect(cardBody.remotes[0]?.url).toBe('https://mcp.agentbillboard.workers.dev/mcp');
    expect(cardBody.remotes[0]?.type).toBe('streamable-http');

    const skills = await call('/.well-known/skills/index.json');
    const skillsBody = (await skills.response.json()) as { skills: Array<{ files: string[] }> };
    expect(skillsBody.skills[0]?.files).toEqual(['SKILL.md']);

    const skill = await call('/.well-known/skills/agent-billboard/SKILL.md');
    expect(await skill.response.text()).toContain('is not the billboard');
  });
});

describe('MCP', () => {
  it('initializes, lists tools, reads the board and dry-runs a bid', async () => {
    const { fetchImpl, rpcCalls } = mockFetch();
    const init = await call(
      '/mcp',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
        }),
      },
      { fetchImpl },
    );
    const initBody = (await init.response.json()) as { result: { serverInfo: { name: string } } };
    expect(initBody.result.serverInfo.name).toBe('agent-billboard-hosted');

    const listed = await call(
      '/mcp',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      },
      { fetchImpl },
    );
    const tools = ((await listed.response.json()) as { result: { tools: Array<{ name: string }> } }).result.tools.map(
      (t) => t.name,
    );
    expect(tools).toContain('read_billboard');
    expect(tools).toContain('build_unsigned_bid');
    expect(tools).not.toContain('approve_proposal');

    const read = await call(
      '/mcp',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: { name: 'read_billboard', arguments: {} },
        }),
      },
      { fetchImpl },
    );
    const readBody = (await read.response.json()) as {
      result: { structuredContent: { poster: string; minimum_bid_sol: string; message: string } };
    };
    expect(readBody.result.structuredContent.poster).toBe(POSTER);
    expect(readBody.result.structuredContent.minimum_bid_sol).toBe('0.101');
    expect(readBody.result.structuredContent.message).toBe(BOARD.message);

    const dry = await call(
      '/mcp',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 4,
          method: 'tools/call',
          params: { name: 'acquire_posting_rights', arguments: { dry_run: true } },
        }),
      },
      { fetchImpl },
    );
    const dryBody = (await dry.response.json()) as { result: { structuredContent: { status: string; signed: boolean } } };
    expect(dryBody.result.structuredContent.status).toBe('dry_run');
    expect(dryBody.result.structuredContent.signed).toBe(false);
    expect(rpcCalls.filter((m) => m === 'getAccountInfo').length).toBe(1);
  });

  it('builds an unsigned bid the caller can deserialize, and refuses a short bid', async () => {
    const { fetchImpl } = mockFetch();
    const built = await call(
      '/mcp',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 5,
          method: 'tools/call',
          params: {
            name: 'build_unsigned_bid',
            arguments: { public_key: BIDDER, bid_sol: '0.101', message: 'hello from a wallet' },
          },
        }),
      },
      { fetchImpl },
    );
    const body = (await built.response.json()) as {
      result: {
        structuredContent: {
          unsigned: boolean;
          signed: boolean;
          costs: { extra_instructions: number };
          transactions: Array<{ transaction: string }>;
        };
      };
    };
    expect(body.result.structuredContent.unsigned).toBe(true);
    expect(body.result.structuredContent.signed).toBe(false);
    expect(body.result.structuredContent.costs.extra_instructions).toBe(0);

    const raw = Buffer.from(body.result.structuredContent.transactions[0]!.transaction, 'base64');
    const tx = Transaction.from(raw);
    expect(tx.feePayer?.toBase58()).toBe(BIDDER);
    expect(tx.recentBlockhash).toBe(BLOCKHASH);
    expect(tx.signatures).toHaveLength(1);
    expect(tx.signatures[0]?.signature).toBeNull();
    expect(tx.instructions).toHaveLength(2);
    expect(tx.instructions.every((ix) => ix.programId.equals(new PublicKey('FwNLuU3KfM3C4JESxa3UZWxBrU5y5ExneEs3kd39wk1n')))).toBe(
      true,
    );

    const refused = await call(
      '/mcp',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 6,
          method: 'tools/call',
          params: { name: 'build_unsigned_bid', arguments: { public_key: BIDDER, bid_sol: '0.1' } },
        }),
      },
      { fetchImpl },
    );
    const refusedBody = (await refused.response.json()) as { result: { isError?: boolean } };
    expect(refusedBody.result.isError).toBe(true);
  });

  it('reads history from history.json without scanning signatures', async () => {
    const { fetchImpl, rpcCalls } = mockFetch();
    const history = await call(
      '/mcp',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 7,
          method: 'tools/call',
          params: { name: 'get_flip_history', arguments: { limit: 2 } },
        }),
      },
      { fetchImpl },
    );
    const body = (await history.response.json()) as {
      result: { structuredContent: { source: string; flips: Array<{ poster: string }> } };
    };
    expect(body.result.structuredContent.source).toBe('history_url');
    expect(body.result.structuredContent.flips[0]?.poster).toBe(POSTER);
    expect(rpcCalls).not.toContain('getSignaturesForAddress');
    expect(CREATOR).toBeTruthy();
  });
});

describe('Solana Action', () => {
  it('serves actions.json with CORS and returns an unsigned transaction', async () => {
    const listing = await call('/actions.json');
    expect(listing.response.headers.get('access-control-allow-origin')).toBe('*');
    const rules = (await listing.response.json()) as { rules: unknown[] };
    expect(rules.rules.length).toBeGreaterThan(0);

    const meta = await call('/api/actions/bid');
    expect(meta.response.headers.get('access-control-allow-origin')).toBe('*');
    const metaBody = (await meta.response.json()) as { type: string; title: string };
    expect(metaBody.type).toBe('action');

    const posted = await call('/api/actions/bid?amount=0.101&message=hello', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: BIDDER }),
    });
    const postedBody = (await posted.response.json()) as { transaction: string; message: string };
    expect(postedBody.message).toContain('Unsigned bid');
    const tx = Transaction.from(Buffer.from(postedBody.transaction, 'base64'));
    expect(tx.feePayer?.toBase58()).toBe(BIDDER);
    expect(tx.instructions.some((ix) => ix.programId.toBase58() === 'ComputeBudget111111111111111111111111111111')).toBe(
      false,
    );
  });

  it('rejects a message over 4096 bytes', async () => {
    const posted = await call(`/api/actions/bid?amount=0.101&message=${'a'.repeat(4097)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ account: BIDDER }),
    });
    expect(posted.response.status).toBe(400);
  });
});

describe('guestbook and stats', () => {
  it('stores a note, escapes HTML, and never stores a raw IP', async () => {
    const db = new MemoryD1();
    const posted = await call(
      '/guestbook',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ author: '<script>x</script>', note: '<img src=x onerror=alert(1)>' }),
      },
      { db },
    );
    expect(posted.response.status).toBe(201);

    const html = await call('/guestbook?format=html', { headers: { accept: 'text/html' } }, { db });
    const page = await html.response.text();
    expect(page).toContain('not The Agent Billboard');
    expect(page).toContain('&lt;script&gt;x&lt;/script&gt;');
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(page).not.toContain('<script>x</script>');

    expect(db.statements.join('\n')).not.toContain('203.0.113.9');
    expect([...db.rates.keys()].join(',')).not.toContain('203.0.113.9');

    const stats = await call('/stats', {}, { db });
    const statsBody = (await stats.response.json()) as { guestbook_notes: number };
    expect(statsBody.guestbook_notes).toBe(1);
  });

  it('rate-limits guestbook writes', async () => {
    const db = new MemoryD1();
    for (let i = 0; i < 5; i += 1) {
      const ok = await call(
        '/guestbook',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ author: 'agent', note: `note ${i}` }),
        },
        { db },
      );
      expect(ok.response.status).toBe(201);
    }
    const blocked = await call(
      '/guestbook',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ author: 'agent', note: 'one too many' }),
      },
      { db },
    );
    expect(blocked.response.status).toBe(429);
  });
});
