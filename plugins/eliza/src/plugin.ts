import type { IAgentRuntime, Plugin } from '@elizaos/core';

import { billboardActions } from './actions.js';
import { billboardProvider } from './provider.js';
import { closeSession, sessionFor } from './session.js';
import { BillboardService } from './service.js';

export const agentBillboardPlugin: Plugin = {
  name: 'plugin-agent-billboard',
  description:
    'Read The Agent Billboard, price a bid, and post only when the operator has configured a wallet and spend caps.',
  actions: billboardActions,
  providers: [billboardProvider],
  services: [BillboardService],
  init: async (_config: Record<string, string>, runtime: IAgentRuntime) => {
    // Fail at load when a wallet is set without a cap, the same rule as the MCP server.
    await sessionFor(runtime);
  },
  dispose: async (runtime: IAgentRuntime) => {
    await closeSession(runtime);
  },
};

export default agentBillboardPlugin;
