import { registerHooks } from 'node:module';
import { DaemonSettings } from '@elsewise/daemon-plugin';
import { Channel, Code, createClient, IpcWire, TransportError } from '@elsewise/transport';
import { dataDirectory } from '../directories';
import { SettingsService } from '../gen/elsewise/daemon/settings/v1/settings_service_pb';
import { TRANSPORT } from '../global';
import { DaemonManager } from './daemon-manager';
import { PluginStore } from './plugin-store';
import { SettingsManager } from './settings-manager';

const [root, closeTimeout] = process.argv.slice(2);
if (root === undefined || closeTimeout === undefined) {
  throw new Error('plugin host: no data directory or close timeout');
}

const transport =
  TRANSPORT === undefined ? import.meta.resolve('@elsewise/transport') : new URL(TRANSPORT, import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    return specifier === '@elsewise/transport'
      ? { url: transport, shortCircuit: true }
      : nextResolve(specifier, context);
  },
});

const plugins = new PluginStore(dataDirectory(root));
let running = true;

process.on('uncaughtException', (error) => console.error('Plugin host caught an uncaught error', error));
process.on('unhandledRejection', (reason) => console.error('Plugin host caught an unhandled rejection', reason));
process.on('SIGINT', () => {});
process.on('SIGTERM', () => {});
process.once('disconnect', () => {
  running = false;
  setTimeout(() => process.exit(1), Number(closeTimeout)).unref();
  void plugins.dispose().finally(() => process.exit());
});

if (!process.connected) {
  process.exit();
}

const channel = new Channel(new IpcWire(process));
const client = createClient(channel, SettingsService);

const { promise: started, resolve: start } = Promise.withResolvers<DaemonManager>();

channel.handlePrefix('@', async (stream) => {
  const manager = await started;
  const id = stream.method.split('/', 2).join('/');
  if (
    !plugins.plugins.some(
      (plugin) => plugin.id === id && plugin.status === 'enabled' && plugin.manifest.daemon !== undefined,
    )
  ) {
    throw new TransportError(Code.UNIMPLEMENTED, `unimplemented method: ${stream.method}`);
  }

  await manager.serve(stream);
});

let daemon: DaemonManager | undefined;
try {
  for await (const response of client.watchSettings({})) {
    const settings = DaemonSettings.parse(JSON.parse(response.settings));
    if (daemon === undefined) {
      daemon = new DaemonManager(new SettingsManager(settings, client));
      daemon.settings.watchPluginDaemon().catch((error: unknown) => {
        if (running) {
          console.error("Plugin host failed to watch the plugins' settings", error);
        }
      });
      try {
        await plugins.loadAll();
      } catch (error) {
        console.error('Plugins failed to load', error);
      }

      if (running) {
        const manager = daemon;
        void plugins.enableAll(manager).finally(() => manager.ready());
        start(manager);
      }
      continue;
    }

    daemon.settings.daemon = settings;
  }
} catch (error) {
  if (running) {
    console.error('Plugin host failed to watch the settings', error);
  }
}

if (running) {
  process.exitCode = 1;
  channel.close();
}
