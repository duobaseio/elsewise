import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: { ewp: 'src/main.ts' },
  format: 'esm',
  platform: 'node',
  fixedExtension: false,
  hash: false,
  define: { ELSEWISE_PRODUCTION: 'true' },
});
