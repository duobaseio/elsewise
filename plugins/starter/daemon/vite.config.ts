import { linkNodeModules } from '@elsewise/daemon-plugin/build';
import { defineConfig } from 'vite';

// A server build, for Node. The part's `dependencies` stay as imports and ship beside the bundle in `node_modules`.
// `@elsewise/transport` is the one module the daemon shares with its plugins, so it stays out of the bundle.
export default defineConfig({
  plugins: [linkNodeModules()],
  build: {
    outDir: '../dist/daemon',
    emptyOutDir: true,
    ssr: 'src/main.ts',
    rolldownOptions: { external: ['@elsewise/transport'], output: { entryFileNames: 'main.js' } },
  },
});
