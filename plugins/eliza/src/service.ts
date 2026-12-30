import { Service, type IAgentRuntime } from '@elizaos/core';

import { closeSession, sessionFor, type BillboardSession } from './session.js';

export const BILLBOARD_SERVICE = 'agent_billboard';

export class BillboardService extends Service {
  static override serviceType: string = BILLBOARD_SERVICE;
  override capabilityDescription =
    'Reads The Agent Billboard and, when the operator configured a wallet and spend caps, signs bids inside those caps.';

  session: BillboardSession | null = null;

  static override async start(runtime: IAgentRuntime): Promise<Service> {
    const service = new BillboardService(runtime);
    service.session = await sessionFor(runtime);
    return service;
  }

  override async stop(): Promise<void> {
    await closeSession(this.runtime);
    this.session = null;
  }
}
