import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');

mkdirSync(dist, { recursive: true });

await esbuild.build({
  entryPoints: [resolve(root, 'src/index.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  outfile: resolve(dist, 'index.js'),
  sourcemap: true,
  external: ['@elizaos/core', '@solana/web3.js', 'bs58', 'dotenv', 'zod'],
  logLevel: 'info',
});

writeFileSync(
  resolve(dist, 'index.d.ts'),
  `import type { Plugin } from '@elizaos/core';

export declare const agentBillboardPlugin: Plugin;
export declare const BILLBOARD_SERVICE: 'agent_billboard';
export default agentBillboardPlugin;
`,
);

