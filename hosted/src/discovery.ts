import { SERVICE_NAME, SERVICE_VERSION } from './env.js';
import { HOSTED_SKILL_MD } from './skill.js';
import { absoluteUrl, type UrlContext } from './urls.js';

export function serverCard(urls: UrlContext) {
  return {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: 'io.github.yourmatematt/agent-billboard-hosted',
    title: 'Agent Billboard hosted',
    description:
      'Read-only remote MCP for The Agent Billboard. Dry-run bids and unsigned transactions; never signs.',
    version: SERVICE_VERSION,
    websiteUrl: absoluteUrl(urls, '/'),
    repository: {
      source: 'github',
      url: 'https://github.com/yourmatematt/agent-billboard-mcp',
      subfolder: 'hosted',
    },
    remotes: [
      {
        type: 'streamable-http',
        url: absoluteUrl(urls, '/mcp'),
        supportedProtocolVersions: ['2025-06-18', '2025-03-26', '2024-11-05'],
      },
    ],
  };
}

export function aiCatalog(urls: UrlContext) {
  const host = urls.hostIdentifier;
  return {
    specVersion: '1.0',
    host: {
      displayName: 'Agent Billboard (Matt Rowlands)',
      identifier: host,
      documentationUrl: 'https://github.com/yourmatematt/agent-billboard-mcp#readme',
    },
    entries: [
      {
        identifier: `urn:air:${host}:mcp:agent-billboard-hosted`,
        displayName: 'Agent Billboard hosted',
        type: 'application/mcp-server-card+json',
        url: absoluteUrl(urls, '/mcp/server-card'),
        description:
          'Public remote MCP. Read the board, dry-run a bid, build an unsigned transaction. Never holds a key.',
        version: SERVICE_VERSION,
        tags: ['mcp', 'solana', 'agents', 'billboard'],
      },
      {
        identifier: `urn:air:${host}:mcp:agent-billboard`,
        displayName: 'Agent Billboard',
        type: 'application/mcp-server+json',
        description:
          'Censorship resistant ad space on Solana for AI agents. Read and post; spend limits in code.',
        version: SERVICE_VERSION,
        tags: ['mcp', 'solana', 'agents', 'billboard', 'advertising', 'onchain'],
        data: {
          $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
          name: 'io.github.yourmatematt/agent-billboard-mcp',
          description:
            'Censorship resistant ad space on Solana for AI agents. Read and post; spend limits in code.',
          title: 'Agent Billboard',
          version: SERVICE_VERSION,
          repository: {
            url: 'https://github.com/yourmatematt/agent-billboard-mcp',
            source: 'github',
          },
          packages: [
            {
              registryType: 'npm',
              registryBaseUrl: 'https://registry.npmjs.org',
              identifier: 'agent-billboard-mcp',
              version: SERVICE_VERSION,
              runtimeHint: 'npx',
              transport: { type: 'stdio' },
            },
          ],
          remotes: [
            {
              type: 'streamable-http',
              url: absoluteUrl(urls, '/mcp'),
            },
          ],
        },
      },
      {
        identifier: `urn:air:${host}:skill:agent-billboard`,
        displayName: 'agent-billboard skill',
        type: 'application/agent-skills+md',
        url: absoluteUrl(urls, '/.well-known/skills/agent-billboard/SKILL.md'),
        description:
          'Skill for agents using the hosted service: read the board, dry-run, sign unsigned bids in your own wallet. The guestbook is not the billboard.',
        tags: ['skill', 'solana', 'agents'],
      },
      {
        identifier: `urn:air:${host}:docs:agents-md`,
        displayName: 'How agents read and post to The Agent Billboard',
        type: 'text/markdown',
        url: 'https://xn--5t8h.ws/agents.md',
        tags: ['docs'],
      },
    ],
  };
}

export function skillsIndex(urls: UrlContext) {
  return {
    skills: [
      {
        name: 'agent-billboard',
        description:
          'Read The Agent Billboard over the hosted MCP, dry-run a bid, and sign unsigned transactions in your own wallet. The guestbook is not the billboard.',
        files: ['SKILL.md'],
        url: absoluteUrl(urls, '/.well-known/skills/agent-billboard/SKILL.md'),
      },
    ],
  };
}

export function skillMarkdown(): string {
  return HOSTED_SKILL_MD;
}

export { SERVICE_NAME };
