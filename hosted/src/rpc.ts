import { cacheGet, cacheSet } from './cache.js';
import { BILLBOARD_ADDRESS, decodeBillboard, type BillboardState } from './layout.js';
import { base64ToBytes } from './tx.js';

export class RpcError extends Error {
  override readonly name = 'RpcError';
}

export interface RpcClient {
  getBillboard(): Promise<BillboardState>;
  getLatestBlockhash(): Promise<string>;
}

interface JsonRpcSuccess<T> {
  result: T;
}

async function rpcCall<T>(
  rpcUrl: string,
  method: string,
  params: unknown[],
  fetchImpl: typeof fetch,
): Promise<T> {
  const response = await fetchImpl(rpcUrl, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json',
      'user-agent': 'agent-billboard-hosted/0.5.1',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 180);
    throw new RpcError(`RPC ${method} HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  const body = (await response.json()) as JsonRpcSuccess<T> & { error?: { message?: string } };
  if (body.error) {
    throw new RpcError(`RPC ${method} failed: ${body.error.message ?? 'unknown error'}`);
  }
  return body.result;
}

export function createRpcClient(options: {
  rpcUrl: string;
  cacheTtlMs: number;
  fetchImpl?: typeof fetch;
}): RpcClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  return {
    async getBillboard() {
      const cached = cacheGet<BillboardState>('billboard');
      if (cached) return cached;
      const result = await rpcCall<{
        value: { data: [string, string] } | null;
      }>(options.rpcUrl, 'getAccountInfo', [BILLBOARD_ADDRESS, { encoding: 'base64' }], fetchImpl);
      if (!result.value) {
        throw new RpcError(`billboard account ${BILLBOARD_ADDRESS} not found`);
      }
      const data = base64ToBytes(result.value.data[0] ?? '');
      const state = decodeBillboard(data);
      cacheSet('billboard', state, options.cacheTtlMs);
      return state;
    },
    async getLatestBlockhash() {
      const cached = cacheGet<string>('blockhash');
      if (cached) return cached;
      const result = await rpcCall<{ value: { blockhash: string } }>(
        options.rpcUrl,
        'getLatestBlockhash',
        [{ commitment: 'confirmed' }],
        fetchImpl,
      );
      const hash = result.value.blockhash;
      cacheSet('blockhash', hash, Math.min(options.cacheTtlMs, 5_000));
      return hash;
    },
  };
}
