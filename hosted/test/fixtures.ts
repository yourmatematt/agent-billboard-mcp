import { encodeBillboard } from '../src/layout.js';
import { bytesToBase64 } from '../src/tx.js';

export const CREATOR = 'GJhtRUcK2QDfJvC7xmxCXy6ZiJZQKB8CBT8bgWnTC5h3';
export const POSTER = 'FqtGBK8cXpRh2sX8JaUpPoTadmgkBznrb8Ajz6LeuuEp';
export const BIDDER = '2KtvVQQ8pM4wXGovnJke1KKN5Mb1UUA1ereLS2bKXrgh';
export const BLOCKHASH = 'EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N';

export const BOARD = {
  creator: CREATOR,
  poster: POSTER,
  amount: 100_000_000n,
  message: 'gm. previous holder here. this slot cost 0.1 SOL.',
};

export const HISTORY = [
  { timestamp: 1_792_027_810_000, poster: POSTER, amount: '100000000' },
  { timestamp: 1_788_403_320_000, poster: CREATOR, amount: '100000000' },
];

export function mockFetch(options?: { board?: typeof BOARD; history?: unknown; rpcCalls?: string[] }) {
  const board = options?.board ?? BOARD;
  const history = options?.history ?? HISTORY;
  const rpcCalls = options?.rpcCalls ?? [];
  const account = bytesToBase64(encodeBillboard(board));

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes('history.json')) {
      return new Response(JSON.stringify(history), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
    rpcCalls.push(body.method ?? 'unknown');
    if (body.method === 'getAccountInfo') {
      return Response.json({
        jsonrpc: '2.0',
        id: 1,
        result: { value: { data: [account, 'base64'] } },
      });
    }
    if (body.method === 'getLatestBlockhash') {
      return Response.json({
        jsonrpc: '2.0',
        id: 1,
        result: { value: { blockhash: BLOCKHASH, lastValidBlockHeight: 1 } },
      });
    }
    return Response.json({ jsonrpc: '2.0', id: 1, error: { message: `unexpected ${body.method}` } });
  };

  return { fetchImpl, rpcCalls };
}
