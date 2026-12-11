import base from '../../../apps/web/vite.config.ts';

// The driven app's renderer: the web app's own config on a port and a dependency cache of its own, so it shares
// neither with a developer's `pnpm dev`.
export default {
  ...base,
  cacheDir: 'node_modules/.vite-run-desktop',
  server: { ...base.server, port: Number(process.env.ELSEWISE_RUN_PORT ?? 43100), strictPort: true },
};
