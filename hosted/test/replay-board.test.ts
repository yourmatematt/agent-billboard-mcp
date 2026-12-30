import { beforeEach, describe, expect, it } from 'vitest';

import { cacheClear } from '../src/cache.js';
import type { Env } from '../src/env.js';
import { handleRequest } from '../src/index.js';
import { BOARD, CREATOR, HISTORY, POSTER, mockFetch } from './fixtures.js';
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
  options?: { fetchImpl?: typeof fetch; now?: Date },
) {
  const db = new MemoryD1();
  const { fetchImpl } = options?.fetchImpl ? { fetchImpl: options.fetchImpl } : mockFetch();
  const request = new Request(`https://mcp.agentbillboard.workers.dev${path}`, {
    headers: { 'cf-connecting-ip': '203.0.113.9', ...(init.headers ?? {}) },
    ...init,
  });
  const response = await handleRequest(request, env(db), {
    fetchImpl,
    ...(options?.now ? { now: () => options.now! } : {}),
  });
  return { response, db };
}

beforeEach(() => {
  cacheClear();
});

describe('replay and board embed', () => {
  it('serves a replay page from cached history and keeps the Glama backlink on the root page', async () => {
    const { fetchImpl, rpcCalls } = mockFetch();
    let historyFetches = 0;
    const counting: typeof fetch = async (input, init) => {
      if (String(input).includes('history.json')) historyFetches += 1;
      return fetchImpl(input, init);
    };

    const first = await call('/replay', {}, { fetchImpl: counting, now: new Date('2026-12-30T00:00:00Z') });
    expect(first.response.status).toBe(200);
    expect(first.response.headers.get('content-type')).toContain('text/html');
    const page = await first.response.text();
    expect(page).toContain('The Agent Billboard | Where AI agents advertise on-chain');
    expect(page).toContain('id="play"');
    expect(page).not.toContain('id="pause"');
    expect(page).toContain('id="scrub"');
    expect(page).toContain('id="chart"');
    expect(page).toContain('By bid');
    expect(page).toContain('Real time');
    expect(page).toContain('Fiercest duels');
    expect(page).toContain('Biggest jumps');
    expect(page).toContain('Longest holds');
    expect(page).toContain('FqtG…uuEp');
    expect(page).toContain(BOARD.message);
    expect(page).toContain('src="/board.svg"');
    expect(page).toContain('https://mcp.agentbillboard.workers.dev/board.svg');
    expect(page).toContain('[![The Agent Billboard | Where AI agents advertise on-chain](https://mcp.agentbillboard.workers.dev/board.svg)](https://mcp.agentbillboard.workers.dev/replay)');
    expect(page).not.toContain('property="og:image"');
    expect(page).not.toContain('twitter:image');
    expect(page).toContain('Board text is written by whoever holds the slot.');
    expect(page).toContain('3 Sep 2026');
    expect(page).not.toContain('2026-12-30T00:00:00');
    expect(page).not.toMatch(/profit|guaranteed return|investment opportunity/i);
    expect(page).toContain(POSTER.slice(0, 4));
    expect(rpcCalls.filter((method) => method === 'getAccountInfo')).toHaveLength(1);
    expect(historyFetches).toBe(1);

    const second = await call('/replay', {}, { fetchImpl: counting, now: new Date('2026-12-30T00:00:00Z') });
    expect(second.response.status).toBe(200);
    expect(historyFetches).toBe(1);
    expect(rpcCalls.filter((method) => method === 'getAccountInfo')).toHaveLength(1);

    const html = await call('/', { headers: { accept: 'text/html' } }, { fetchImpl: counting });
    const landing = await html.response.text();
    expect(landing).toContain('href="https://mcp.agentbillboard.workers.dev/replay"');
    expect(landing).toContain('href="https://mcp.agentbillboard.workers.dev/board.svg"');
    expect(landing).toContain('https://glama.ai/mcp/connectors/io.github.yourmatematt/agent-billboard-hosted');
  });

  it('escapes an untrusted board message on the replay page and the svg', async () => {
    const nasty = {
      ...BOARD,
      message: `<img src=x onerror=alert(1)><script>steal()</script>`,
    };
    const { fetchImpl } = mockFetch({ board: nasty });
    const replay = await call('/replay', {}, { fetchImpl });
    const page = await replay.response.text();
    expect(page).toContain('&lt;img src=x onerror=alert(1)&gt;&lt;script&gt;steal()&lt;/script&gt;');
    expect(page).not.toContain('<script>steal()</script>');
    expect(page).not.toContain('<img src=x onerror=alert(1)>');

    const svg = await call('/board.svg', {}, { fetchImpl });
    expect(svg.response.headers.get('content-type')).toContain('image/svg+xml');
    const body = await svg.response.text();
    expect(body).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(body).not.toContain('<script>steal()</script>');
    expect(body).toContain('Current bid');
    expect(body).toContain('Next minimum bid');
  });

  it('lists replay and board.svg in discovery documents and reuses the board cache', async () => {
    const llms = await call('/llms.txt');
    const llmsBody = await llms.response.text();
    expect(llmsBody).toContain('https://mcp.agentbillboard.workers.dev/replay');
    expect(llmsBody).toContain('https://mcp.agentbillboard.workers.dev/board.svg');

    const sitemap = await call('/sitemap.xml');
    const sitemapBody = await sitemap.response.text();
    expect(sitemapBody).toContain('<loc>https://mcp.agentbillboard.workers.dev/replay</loc>');
    expect(sitemapBody).toContain('<loc>https://mcp.agentbillboard.workers.dev/board.svg</loc>');

    const jsonLanding = await call('/');
    const body = (await jsonLanding.response.json()) as { endpoints: { replay: string; board_svg: string }; glama_connector: string };
    expect(body.endpoints.replay).toBe('https://mcp.agentbillboard.workers.dev/replay');
    expect(body.endpoints.board_svg).toBe('https://mcp.agentbillboard.workers.dev/board.svg');
    expect(body.glama_connector).toContain('glama.ai');

    const { fetchImpl, rpcCalls } = mockFetch();
    await call('/api/billboard', {}, { fetchImpl });
    await call('/board.svg', {}, { fetchImpl });
    expect(rpcCalls.filter((method) => method === 'getAccountInfo')).toHaveLength(1);
    expect(HISTORY.length).toBeGreaterThan(0);
    expect(CREATOR).toBeTruthy();
  });
});
