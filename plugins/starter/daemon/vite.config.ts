import { linkNodeModules, peer } from '@elsewise/daemon-plugin/build';
import { defineConfig } from 'vite';

// A server build, for Node. The modules Elsewise shares with its plugins stay out of the bundle; it provides them at
// runtime. The part's `dependencies` stay as imports and ship beside the bundle in `node_modules`.
export default defineConfig({
  plugins: [linkNodeModules()],
  build: {
    outDir: '../dist/daemon',
    emptyOutDir: true,
    ssr: 'src/main.ts',
    rolldownOptions: { external: peer, output: { entryFileNames: 'main.js' } },
  },
});
