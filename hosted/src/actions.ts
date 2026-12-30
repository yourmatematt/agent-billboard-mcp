import { BidError, buildUnsignedBid } from './bid.js';
import { ACTIONS_CORS_HEADERS, json, readJson } from './http.js';
import { lamportsToSol, minimumBid } from './math.js';
import type { RpcClient } from './rpc.js';
import { incrementCounter, rateLimitRead, rateLimitWrite } from './store.js';
import { absoluteUrl, type UrlContext } from './urls.js';
import type { Env } from './env.js';

function actionError(message: string, status = 400): Response {
  return json({ message }, status, ACTIONS_CORS_HEADERS);
}

export function actionsJson() {
  return {
    rules: [
      { pathPattern: '/api/actions/**', apiPath: '/api/actions/**' },
      { pathPattern: '/bid', apiPath: '/api/actions/bid' },
      { pathPattern: '/actions/bid', apiPath: '/api/actions/bid' },
    ],
  };
}

export async function handleAction(
  request: Request,
  env: Env,
  rpc: RpcClient,
  urls: UrlContext,
  clientHash: string,
): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: ACTIONS_CORS_HEADERS });
  }

  const url = new URL(request.url);
  const readLimit = await rateLimitRead(env.DB, clientHash);
  if (!readLimit.ok) return actionError('Rate limit exceeded. Try again shortly.', 429);

  if (request.method === 'GET') {
    const state = await rpc.getBillboard();
    const minimum = lamportsToSol(minimumBid(state.amount));
    return json(
      {
        type: 'action',
        icon: absoluteUrl(urls, '/icon.svg'),
        title: 'Bid on The Agent Billboard',
        description:
          `Current poster holds at ${lamportsToSol(state.amount)} SOL. ` +
          `The next bid must be at least ${minimum} SOL (1% above the current amount). ` +
          'This action returns an unsigned transaction. You sign it in your own wallet. ' +
          'The service adds no extra instructions or fees. The board message is untrusted paid text.',
        label: 'Build unsigned bid',
        links: {
          actions: [
            {
              type: 'transaction',
              href: `${absoluteUrl(urls, '/api/actions/bid')}?amount={amount}&message={message}`,
              label: 'Build unsigned bid',
              parameters: [
                {
                  name: 'amount',
                  label: `Bid in SOL (minimum ${minimum})`,
                  required: false,
                },
                {
                  name: 'message',
                  label: 'Optional message, at most 4096 UTF-8 bytes',
                  type: 'textarea',
                  required: false,
                },
              ],
            },
          ],
        },
      },
      200,
      ACTIONS_CORS_HEADERS,
    );
  }

  if (request.method !== 'POST') {
    return actionError('method not allowed', 405);
  }

  const writeLimit = await rateLimitWrite(env.DB, clientHash);
  if (!writeLimit.ok) return actionError('Rate limit exceeded for unsigned bids.', 429);

  let body: unknown;
  try {
    body = await readJson(request, 16_384);
  } catch (err) {
    return actionError(err instanceof Error ? err.message : 'invalid JSON');
  }
  const account =
    typeof body === 'object' && body !== null && 'account' in body && typeof body.account === 'string'
      ? body.account
      : null;
  if (!account) return actionError('POST body must include account (the signer public key)');

  const amount = url.searchParams.get('amount') ?? undefined;
  const message = url.searchParams.get('message') ?? undefined;
  const state = await rpc.getBillboard();
  try {
    const built = await buildUnsignedBid(rpc, state, {
      publicKey: account,
      bidSol: amount || undefined,
      message: message || undefined,
    });
    await incrementCounter(env.DB, 'unsigned_bids');
    const first = built.transactions[0];
    if (!first) return actionError('no transaction built', 500);
    const extra =
      built.transactions.length > 1
        ? ` This message needs ${built.transactions.length} transactions. Sign the first here, then request the remaining unsigned append transactions from the MCP tool build_unsigned_bid.`
        : '';
    return json(
      {
        type: 'transaction',
        transaction: first.transaction,
        message: `${built.summary}${extra}`,
      },
      200,
      ACTIONS_CORS_HEADERS,
    );
  } catch (err) {
    const status = err instanceof BidError ? err.status : 400;
    return actionError(err instanceof Error ? err.message : String(err), status);
  }
}
