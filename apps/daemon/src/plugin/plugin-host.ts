import { DaemonSettings } from '@elsewise/daemon-plugin';
import { Channel, createClient, IpcWire, serve } from '@elsewise/transport';
import { dataDirectory } from '../directories';
import { PluginHostService } from '../gen/elsewise/daemon/plugin/v1/plugin_host_service_pb';
import { PluginService } from '../gen/elsewise/daemon/plugin/v1/plugin_service_pb';
import { SettingsService } from '../gen/elsewise/daemon/settings/v1/settings_service_pb';
import { TerminalService } from '../gen/elsewise/daemon/terminal/v1/terminal_service_pb';
import { AgentManager } from './agent-manager';
import { DaemonManager } from './daemon-manager';
import { sharePeerModules } from './peer-modules';
import { PluginStore } from './plugin-store';
import { SettingsManager } from './settings-manager';
import { TerminalManager } from './terminal-manager';

const [root, closeTimeout] = process.argv.slice(2);
if (root === undefined || closeTimeout === undefined) {
  throw new Error('plugin host: no data directory or close timeout');
}

sharePeerModules();

const data = dataDirectory(root);
const plugins = new PluginStore(data);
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
const settingsClient = createClient(channel, SettingsService);
const terminalClient = createClient(channel, TerminalService);

const { promise: started, resolve: start } = Promise.withResolvers<DaemonManager>();
serve(channel, PluginService, {
  call: async (request, { signal }) => (await started).call(request, signal),
  async *stream(requests, { signal }) {
    yield* (await started).stream(requests, signal);
  },
});
serve(channel, PluginHostService, {
  async *watchAgents(_request, { signal }) {
    yield* (await started).agents.watchAgents(signal);
  },
  getAgentCommand: async (request, { signal }) => (await started).agents.getAgentCommand(request, signal),
});

let daemon: DaemonManager | undefined;
try {
  for await (const response of settingsClient.watchSettings({})) {
    const settings = DaemonSettings.parse(JSON.parse(response.settings));
    if (daemon === undefined) {
      const manager = new DaemonManager(
        new SettingsManager(settings, settingsClient),
        new AgentManager(terminalClient),
        new TerminalManager(terminalClient),
        data.pluginsData,
      );
      daemon = manager;
      start(manager);

      manager.settings.watchPluginDaemon().catch((error: unknown) => {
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
        void plugins.enableAll(manager).finally(() => manager.ready());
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
