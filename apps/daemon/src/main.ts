import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { daemonConfigDir, daemonDataDir, loadSettings, projectDir } from '@elsewise/core/node';
import { DaemonSettings, DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { createDaemon } from './daemon';
import { configDirectory } from './directories';
import { loginEnvironment } from './environment';
import { PLUGIN_HOST } from './global';
import { startWebSocketServer } from './websocket';

const port = Number(process.env.ELSEWISE_DAEMON_PORT ?? 0);
const token = process.env.ELSEWISE_DAEMON_TOKEN ?? randomBytes(32).toString('base64url');
const config = configDirectory(process.env.ELSEWISE_DAEMON_CONFIG ?? daemonConfigDir());
const dataDirectory = path.resolve(process.env.ELSEWISE_DAEMON_DATA ?? daemonDataDir());
const codeDirectory = process.env.ELSEWISE_DAEMON_CODE ?? projectDir();

// Everything the daemon runs inherits its environment.
const { timeout } = loadSettings(config.settings, DaemonSettings, DEFAULT_DAEMON_SETTINGS).shellEnvironment;
Object.assign(process.env, await loginEnvironment(undefined, timeout));

const module = fileURLToPath(new URL(PLUGIN_HOST, import.meta.url));
const daemon = await createDaemon({
  configDirectory: config.root,
  dataDirectory,
  codeDirectory,
  pluginHost: { module },
});
const server = await startWebSocketServer(daemon, { port, token });
process.stdout.write(`${JSON.stringify({ port: server.port, token })}\n`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void server.close().finally(() => daemon.close());
  });
}
