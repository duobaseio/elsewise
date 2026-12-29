import { defineConfig } from 'tsdown';
import { copyStarter, STARTER } from './src/commands/init/starter';

export default defineConfig({
  entry: { ewp: 'src/main.ts' },
  format: 'esm',
  platform: 'node',
  fixedExtension: false,
  hash: false,
  define: { ELSEWISE_PRODUCTION: 'true' },
  hooks: { 'build:done': () => copyStarter(STARTER, 'dist/starter') },
});
