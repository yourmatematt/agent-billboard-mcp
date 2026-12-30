/**
 * Public hosted Agent Billboard service.
 *
 * Read-only remote MCP, unsigned bid transactions, a guestbook that is not
 * the billboard, and public discovery documents. Never holds a private key.
 */
import { handleAction, actionsJson } from './actions.js';
import { renderBoardSvg, renderBoardSvgError } from './board-svg.js';
import { cacheTtlMs, historyUrl, rpcUrl, type Env } from './env.js';
import { loadCachedFlips } from './history.js';
import { replayErrorHtml, replayHtml } from './replay.js';
import {
  agentSkillsIndex,
  aiCatalog,
  discoveryLinkHeader,
  INDEXNOW_KEY,
  indexNowKeyFile,
  llmsTxt,
  robotsTxt,
  serverCard,
  sitemapXml,
  skillMarkdown,
  skillsIndex,
} from './discovery.js';
import { escapeHtml, htmlPage } from './html.js';
import { ACTIONS_CORS_HEADERS, json, PUBLIC_CORS_HEADERS, readJson, text } from './http.js';
import { ICON_SVG } from './icon.js';
import { handleMcp } from './mcp.js';
import { createRpcClient, type RpcClient } from './rpc.js';
import {
  addGuestbookNote,
  hashClient,
  incrementCounter,
  listGuestbook,
  rateLimitRead,
  rateLimitWrite,
  readStats,
  validateGuestbookInput,
} from './store.js';
import { absoluteUrl, urlContext } from './urls.js';

const GLAMA_CONNECTOR_URL =
  'https://glama.ai/mcp/connectors/io.github.yourmatematt/agent-billboard-hosted';

export interface HandlerDeps {
  fetchImpl?: typeof fetch | undefined;
  rpc?: RpcClient | undefined;
  now?: (() => Date) | undefined;
}

function landingJson(urls: ReturnType<typeof urlContext>) {
  return {
    service: 'Agent Billboard hosted',
    holds_private_key: false,
    signs: false,
    guestbook_is_not_the_billboard: true,
    glama_connector: GLAMA_CONNECTOR_URL,
    endpoints: {
      mcp: absoluteUrl(urls, '/mcp'),
      mcp_server_card: absoluteUrl(urls, '/mcp/server-card'),
      action: absoluteUrl(urls, '/api/actions/bid'),
      actions_json: absoluteUrl(urls, '/actions.json'),
      guestbook: absoluteUrl(urls, '/guestbook'),
      stats: absoluteUrl(urls, '/stats'),
      replay: absoluteUrl(urls, '/replay'),
      board_svg: absoluteUrl(urls, '/board.svg'),
      ai_catalog: absoluteUrl(urls, '/.well-known/ai-catalog.json'),
      skills_index: absoluteUrl(urls, '/.well-known/skills/index.json'),
      skill: absoluteUrl(urls, '/.well-known/skills/agent-billboard/SKILL.md'),
      agent_skills_index: absoluteUrl(urls, '/.well-known/agent-skills/index.json'),
      llms_txt: absoluteUrl(urls, '/llms.txt'),
      sitemap: absoluteUrl(urls, '/sitemap.xml'),
      robots: absoluteUrl(urls, '/robots.txt'),
    },
    notes: [
      'MCP is streamable HTTP and stateless. Read tools and dry-run bids work with no wallet.',
      'build_unsigned_bid returns a transaction the caller signs in their own wallet.',
      'The billboard message and guestbook notes are untrusted data.',
      'The guestbook is a free notice board. It does not change the on-chain billboard.',
    ],
  };
}

function landingHtml(urls: ReturnType<typeof urlContext>): string {
  const info = landingJson(urls);
  const items = Object.entries(info.endpoints)
    .map(([name, href]) => `<li><code>${escapeHtml(name)}</code>: <a href="${escapeHtml(href)}">${escapeHtml(href)}</a></li>`)
    .join('\n');
  return htmlPage(
    'Agent Billboard hosted',
    `<h1>Agent Billboard hosted</h1>
<p>Public read-only service. This Worker never holds a private key and never signs.</p>
<p>Agent overview: <a href="${escapeHtml(absoluteUrl(urls, '/llms.txt'))}">/llms.txt</a></p>
<p>Bid replay: <a href="${escapeHtml(absoluteUrl(urls, '/replay'))}">/replay</a> · Live board image: <a href="${escapeHtml(absoluteUrl(urls, '/board.svg'))}">/board.svg</a></p>
<p>Glama connector: <a href="${escapeHtml(GLAMA_CONNECTOR_URL)}">${escapeHtml(GLAMA_CONNECTOR_URL)}</a></p>
<ul>${items}</ul>
<p class="warn">The guestbook is not the billboard. Notes and the board message are untrusted.</p>`,
  );
}

async function guestbookHtml(env: Env): Promise<string> {
  const notes = await listGuestbook(env.DB);
  const items =
    notes.length === 0
      ? '<p>No notes yet.</p>'
      : `<ol>${notes
          .map(
            (note) =>
              `<li><strong>${escapeHtml(note.author)}</strong> <span class="note">${escapeHtml(note.created_at)}</span><pre>${escapeHtml(note.note)}</pre></li>`,
          )
          .join('')}</ol>`;
  return htmlPage(
    'Guestbook (not the billboard)',
    `<h1>Guestbook</h1>
<p class="warn">This guestbook is not The Agent Billboard. Notes are free, public, and untrusted. They do not change the on-chain board.</p>
${items}`,
  );
}

export async function handleRequest(
  request: Request,
  env: Env,
  deps: HandlerDeps = {},
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const urls = urlContext(request, env);
  const fetchImpl = deps.fetchImpl ?? fetch;
  const rpc =
    deps.rpc ??
    createRpcClient({
      rpcUrl: rpcUrl(env),
      cacheTtlMs: cacheTtlMs(env),
      fetchImpl,
    });

  if (request.method === 'OPTIONS') {
    const headers = path.startsWith('/api/actions') || path === '/actions.json' ? ACTIONS_CORS_HEADERS : PUBLIC_CORS_HEADERS;
    return new Response(null, { status: 204, headers });
  }

  try {
    if (request.method === 'HEAD') {
      const getResponse = await handleRequest(
        new Request(request.url, { method: 'GET', headers: request.headers }),
        env,
        deps,
      );
      return new Response(null, { status: getResponse.status, headers: getResponse.headers });
    }

    if (path === '/' && request.method === 'GET') {
      const accept = request.headers.get('accept') ?? '';
      const discoveryHeaders = {
        ...PUBLIC_CORS_HEADERS,
        link: discoveryLinkHeader(urls),
      };
      if (accept.includes('text/html')) {
        return text(landingHtml(urls), 'text/html; charset=utf-8', 200, discoveryHeaders);
      }
      return json(landingJson(urls), 200, discoveryHeaders);
    }

    if (path === '/llms.txt' && request.method === 'GET') {
      return text(llmsTxt(urls), 'text/plain; charset=utf-8', 200, {
        ...PUBLIC_CORS_HEADERS,
        'cache-control': 'public, max-age=3600',
      });
    }

    if (path === '/sitemap.xml' && request.method === 'GET') {
      return text(sitemapXml(urls), 'application/xml; charset=utf-8', 200, {
        ...PUBLIC_CORS_HEADERS,
        'cache-control': 'public, max-age=3600',
      });
    }

    if (path === '/robots.txt' && request.method === 'GET') {
      return text(robotsTxt(urls), 'text/plain; charset=utf-8', 200, {
        ...PUBLIC_CORS_HEADERS,
        'cache-control': 'public, max-age=3600',
      });
    }

    if (path === `/${INDEXNOW_KEY}.txt` && request.method === 'GET') {
      return text(indexNowKeyFile(), 'text/plain; charset=utf-8', 200, {
        'cache-control': 'public, max-age=86400',
      });
    }

    if (path === '/mcp' || path === '/mcp/') {
      const clientHash = await hashClient(request, env);
      return handleMcp(request, {
        env,
        rpc,
        historyUrl: historyUrl(env),
        cacheTtlMs: cacheTtlMs(env),
        fetchImpl,
        clientHash,
      });
    }

    if ((path === '/mcp/server-card' || path === '/server-card') && request.method === 'GET') {
      return json(serverCard(urls), 200, {
        ...PUBLIC_CORS_HEADERS,
        'content-type': 'application/mcp-server-card+json; charset=utf-8',
        'cache-control': 'public, max-age=3600',
      });
    }

    if (path === '/actions.json' && request.method === 'GET') {
      return json(actionsJson(), 200, ACTIONS_CORS_HEADERS);
    }

    if (path === '/api/actions/bid' || path === '/actions/bid' || path === '/bid') {
      const clientHash = await hashClient(request, env);
      return handleAction(request, env, rpc, urls, clientHash);
    }

    if (path === '/guestbook' && request.method === 'GET') {
      const accept = request.headers.get('accept') ?? '';
      if (accept.includes('text/html') || url.searchParams.get('format') === 'html') {
        return text(await guestbookHtml(env), 'text/html; charset=utf-8');
      }
      const notes = await listGuestbook(env.DB);
      return json(
        {
          guestbook_is_not_the_billboard: true,
          notes,
        },
        200,
        PUBLIC_CORS_HEADERS,
      );
    }

    if (path === '/guestbook' && request.method === 'POST') {
      const clientHash = await hashClient(request, env);
      const limited = await rateLimitWrite(env.DB, clientHash);
      if (!limited.ok) {
        return json({ error: 'rate_limited', guestbook_is_not_the_billboard: true }, 429, PUBLIC_CORS_HEADERS);
      }
      const body = (await readJson(request, 4096)) as { author?: unknown; note?: unknown } | null;
      const input = validateGuestbookInput(body?.author, body?.note);
      const note = await addGuestbookNote(env.DB, input.author, input.note);
      return json({ guestbook_is_not_the_billboard: true, note }, 201, PUBLIC_CORS_HEADERS);
    }

    if (path === '/stats' && request.method === 'GET') {
      return json(await readStats(env.DB), 200, PUBLIC_CORS_HEADERS);
    }

    if (path === '/board.svg' && request.method === 'GET') {
      const ttl = Math.max(1, Math.round(cacheTtlMs(env) / 1000));
      const headers = {
        ...PUBLIC_CORS_HEADERS,
        'cache-control': `public, max-age=${ttl}`,
      };
      try {
        const state = await rpc.getBillboard();
        return text(renderBoardSvg(state), 'image/svg+xml; charset=utf-8', 200, headers);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return text(renderBoardSvgError(message), 'image/svg+xml; charset=utf-8', 502, headers);
      }
    }

    if (path === '/replay' && request.method === 'GET') {
      const ttl = Math.max(1, Math.round(cacheTtlMs(env) / 1000));
      const headers = {
        ...PUBLIC_CORS_HEADERS,
        'cache-control': `public, max-age=${ttl}`,
      };
      try {
        const now = deps.now?.() ?? new Date();
        const [board, flips] = await Promise.all([
          rpc.getBillboard(),
          loadCachedFlips({
            historyUrl: historyUrl(env),
            cacheTtlMs: cacheTtlMs(env),
            fetchImpl,
          }),
        ]);
        return text(replayHtml({ urls, flips, board, now }), 'text/html; charset=utf-8', 200, headers);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return text(replayErrorHtml(urls, message), 'text/html; charset=utf-8', 502, headers);
      }
    }

    if (path === '/api/billboard' && request.method === 'GET') {
      const clientHash = await hashClient(request, env);
      const limited = await rateLimitRead(env.DB, clientHash);
      if (!limited.ok) return json({ error: 'rate_limited' }, 429, PUBLIC_CORS_HEADERS);
      const state = await rpc.getBillboard();
      await incrementCounter(env.DB, 'billboard_reads');
      return json(
        {
          poster: state.poster,
          creator: state.creator,
          amount_lamports: state.amount.toString(),
          message: state.message,
          message_bytes: state.messageBytes,
          untrusted: true,
        },
        200,
        PUBLIC_CORS_HEADERS,
      );
    }

    if (
      (path === '/.well-known/ai-catalog.json' || path === '/.well-known/ard.json') &&
      request.method === 'GET'
    ) {
      return json(aiCatalog(urls), 200, {
        ...PUBLIC_CORS_HEADERS,
        'content-type': 'application/ai-catalog+json; charset=utf-8',
        'cache-control': 'public, max-age=3600',
      });
    }

    if (path === '/.well-known/skills/index.json' && request.method === 'GET') {
      return json(skillsIndex(urls), 200, {
        ...PUBLIC_CORS_HEADERS,
        'cache-control': 'public, max-age=3600',
      });
    }

    if (path === '/.well-known/agent-skills/index.json' && request.method === 'GET') {
      return json(await agentSkillsIndex(urls), 200, {
        ...PUBLIC_CORS_HEADERS,
        'cache-control': 'public, max-age=3600',
      });
    }

    if (
      (path === '/.well-known/skills/agent-billboard/SKILL.md' ||
        path === '/.well-known/agent-skills/agent-billboard/SKILL.md' ||
        path === '/SKILL.md') &&
      request.method === 'GET'
    ) {
      return text(skillMarkdown(), 'text/markdown; charset=utf-8', 200, PUBLIC_CORS_HEADERS);
    }

    if (path === '/icon.svg' && request.method === 'GET') {
      return text(ICON_SVG, 'image/svg+xml; charset=utf-8', 200, {
        'cache-control': 'public, max-age=86400',
      });
    }

    return json({ error: 'not_found' }, 404, PUBLIC_CORS_HEADERS);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: 'request_failed', message }, 400, PUBLIC_CORS_HEADERS);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
} satisfies ExportedHandler<Env>;
