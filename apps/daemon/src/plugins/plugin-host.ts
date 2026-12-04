import { type Daemon, DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { dataDirectory } from '../directories';
import { PluginStore } from './plugin-store';

const [root, closeTimeout] = process.argv.slice(2);
if (root === undefined || closeTimeout === undefined) {
  throw new Error('plugin host: no data directory or close timeout');
}

process.on('uncaughtException', (error) => console.error('Plugin host caught an uncaught error', error));
process.on('unhandledRejection', (reason) => console.error('Plugin host caught an unhandled rejection', reason));
process.on('SIGINT', () => {});
process.on('SIGTERM', () => {});

const plugins = new PluginStore(dataDirectory(root));
process.once('disconnect', () => {
  setTimeout(() => process.exit(1), Number(closeTimeout)).unref();
  void plugins.disableAll().finally(() => process.exit());
});
if (!process.connected) {
  process.exit();
}

// TODO: Pass the daemon's settings once the plugin host receives them from the daemon.
const api: Daemon = { settings: DEFAULT_DAEMON_SETTINGS };
try {
  await plugins.loadAll();
} catch (error) {
  console.error('Plugins failed to load', error);
}
void plugins.enableAll(api);
