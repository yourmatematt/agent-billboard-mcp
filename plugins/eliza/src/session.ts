/**
 * One billboard session per Eliza runtime.
 *
 * The session is the MCP server's own context: the same config rules, the
 * same reader, the same spend limiter, the same proposal store. The plugin
 * does not reimplement bidding. It calls the tool functions that already
 * enforce the caps.
 */
import type { IAgentRuntime } from '@elizaos/core';

import { loadConfig, type Config } from '../../../src/config.js';
import { createRuntime } from '../../../src/runtime.js';
import type { Rpc } from '../../../src/rpc/Rpc.js';
import { createContext, type ServerContext } from '../../../src/server.js';
import { envFromRuntime } from './settings.js';

export interface OpenSessionOptions {
  /** Defaults to the runtime's billboard settings, then `process.env`. */
  env?: NodeJS.ProcessEnv;
  cwd?: string;
  /** `null` skips `.env`. Default: `<cwd>/.env`, same as the MCP server. */
  dotenvPath?: string | null;
  /**
   * Injected RPC. Tests pass a `MockRpc` so nothing dials mainnet.
   * When omitted, `createRuntime` chooses the sandbox mock or Solana RPC.
   */
  rpc?: Rpc;
  now?: () => Date;
  warn?: (message: string) => void;
  fetch?: typeof globalThis.fetch;
}

export interface BillboardSession {
  readonly context: ServerContext;
  close(): void;
}

const sessions = new WeakMap<IAgentRuntime, Promise<BillboardSession>>();

export async function openSession(options: OpenSessionOptions = {}): Promise<BillboardSession> {
  const cwd = options.cwd ?? process.cwd();
  const config = loadConfig(options.env ?? process.env, {
    cwd,
    ...(options.dotenvPath === undefined ? {} : { dotenvPath: options.dotenvPath }),
  });
  const context = await contextFor(config, options);
  if (config.keypair !== null) context.reader.subscribe();
  return {
    context,
    close() {
      context.reader.unsubscribe();
    },
  };
}

async function contextFor(config: Config, options: OpenSessionOptions): Promise<ServerContext> {
  const shared = {
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.warn === undefined ? {} : { warn: options.warn }),
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  };
  if (options.rpc !== undefined) {
    return createContext(config, options.rpc, shared);
  }
  const runtime = await createRuntime(config);
  if (options.now === undefined && options.warn === undefined && options.fetch === undefined) {
    return runtime.context;
  }
  return createContext(config, runtime.rpc, {
    ...shared,
    fetch: options.fetch ?? runtime.context.fetch,
  });
}

/** Opens the session once per runtime. A failed open is not cached. */
export function sessionFor(runtime: IAgentRuntime): Promise<BillboardSession> {
  const existing = sessions.get(runtime);
  if (existing !== undefined) return existing;
  const pending = openSession({
    env: envFromRuntime(runtime),
    warn: (message) => {
      process.stderr.write(`${message}\n`);
    },
  }).catch((err: unknown) => {
    sessions.delete(runtime);
    throw err;
  });
  sessions.set(runtime, pending);
  return pending;
}

/** Test hook: pin a session to a runtime without reading the process environment. */
export function bindSession(runtime: IAgentRuntime, session: Promise<BillboardSession>): void {
  sessions.set(runtime, session);
}

export async function closeSession(runtime: IAgentRuntime): Promise<void> {
  const pending = sessions.get(runtime);
  sessions.delete(runtime);
  if (pending === undefined) return;
  const session = await pending;
  session.close();
}
