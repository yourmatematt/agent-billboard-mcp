/**
 * Eliza settings, turned into the same environment `loadConfig` already
 * validates for the MCP server. A character setting wins over `process.env`.
 * The secret, if any, is copied through and never logged here.
 */
import type { IAgentRuntime } from '@elizaos/core';

import { CONFIG_VARS } from '../../../src/config.js';

export function readSetting(runtime: IAgentRuntime, key: string): string | undefined {
  const fromRuntime = runtime.getSetting(key);
  if (fromRuntime !== null && fromRuntime !== undefined && String(fromRuntime).trim() !== '') {
    return String(fromRuntime);
  }
  const fromEnv = process.env[key];
  if (fromEnv !== undefined && fromEnv.trim() !== '') return fromEnv;
  return undefined;
}

/** The billboard variables, ready for `loadConfig`. */
export function envFromRuntime(runtime: IAgentRuntime): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const name of CONFIG_VARS) {
    const value = readSetting(runtime, name);
    if (value !== undefined) env[name] = value;
  }
  return env;
}
