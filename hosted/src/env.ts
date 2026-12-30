export interface Env {
  DB: D1Database;
  RPC_URL?: string;
  HISTORY_URL?: string;
  PUBLIC_BASE_URL?: string;
  CACHE_TTL_SECONDS?: string;
  RATE_LIMIT_SALT?: string;
}

export const DEFAULT_RPC_URL = 'https://api.mainnet-beta.solana.com';
export const DEFAULT_HISTORY_URL = 'https://i.xn--5t8h.ws/history.json';
export const SERVICE_NAME = 'agent-billboard-hosted';
export const SERVICE_VERSION = '0.5.1';
export const MCP_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;

export function rpcUrl(env: Env): string {
  const value = env.RPC_URL?.trim();
  return value && value.length > 0 ? value : DEFAULT_RPC_URL;
}

export function historyUrl(env: Env): string {
  const value = env.HISTORY_URL?.trim();
  return value && value.length > 0 ? value : DEFAULT_HISTORY_URL;
}

export function cacheTtlMs(env: Env): number {
  const parsed = Number(env.CACHE_TTL_SECONDS ?? '8');
  if (!Number.isFinite(parsed) || parsed < 0) return 8_000;
  return Math.min(60, parsed) * 1000;
}

export function rateLimitSalt(env: Env): string {
  const value = env.RATE_LIMIT_SALT?.trim();
  return value && value.length > 0 ? value : 'agent-billboard-hosted-local';
}
