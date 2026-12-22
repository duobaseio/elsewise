// Bundles main and preload into out/ with --production and out-dev/ without, each as a single CommonJS file with its
// workspace dependencies inlined: the packaged app ships without node_modules, and a sandboxed preload cannot `require`
// other files.
import fs from 'node:fs';
import { build } from 'esbuild';

const production = process.argv.includes('--production');
const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));

await build({
  entryPoints: ['src/main/index.ts', 'src/preload/index.ts'],
  outdir: production ? 'out' : 'out-dev',
  outbase: 'src',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  external: ['electron'],
  sourcemap: true,
  define: {
    ELSEWISE_PRODUCTION: JSON.stringify(production),
    ELSEWISE_VERSION: JSON.stringify(version),
  },
});
