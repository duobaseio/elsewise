import type { Daemons } from '@elsewise/frontend-plugin';
import { Channel, createClient, WebSocketWire } from '@elsewise/transport';
import { type QueryClient, queryOptions, useSuspenseQuery } from '@tanstack/react-query';
import { DaemonManager } from '@/daemon/daemon-manager';
import { FileSystemService } from '@/gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import { GitService } from '@/gen/elsewise/daemon/git/v1/git_service_pb';
import { PluginService } from '@/gen/elsewise/daemon/plugin/v1/plugin_service_pb';
import { ProjectService } from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import { SettingsService } from '@/gen/elsewise/daemon/settings/v1/settings_service_pb';
import { TerminalService } from '@/gen/elsewise/daemon/terminal/v1/terminal_service_pb';

/**
 * The id of the daemon the desktop app runs on its own machine.
 */
export const LOCAL_DAEMON_ID = 'local';

/**
 * The daemons.
 */
export class DaemonsManager implements Daemons {
  readonly #client: QueryClient;

  constructor(client: QueryClient) {
    this.#client = client;
  }

  /**
   * Returns the daemon with `id`.
   */
  get(id: string): Promise<DaemonManager> {
    return this.#client.query(daemonQuery(id));
  }
}

/**
 * Returns the daemon with `id`, suspending until it has connected.
 */
export function useDaemon(id: string): DaemonManager {
  return useSuspenseQuery(daemonQuery(id)).data;
}

/**
 * Returns the query for the daemon with `id`, which connects to it once.
 */
export function daemonQuery(id: string) {
  return queryOptions({
    queryKey: ['daemons', id],
    queryFn: async (): Promise<DaemonManager> => {
      // TODO: Reconnect when the channel closes. Requires transport changes.
      // TODO: Connect to remote daemons once remotes exist.
      const bridge = id === LOCAL_DAEMON_ID ? window.bridge?.daemon : undefined;
      if (bridge === undefined) {
        throw new Error(id === LOCAL_DAEMON_ID ? 'No daemon outside the desktop app.' : `No daemon ${id}.`);
      }

      const { port, token } = await bridge.connection();
      const socket = new WebSocket(`ws://127.0.0.1:${port}`, ['elsewise.daemon.v1', `elsewise.daemon.token.${token}`]);
      const channel = new Channel(await WebSocketWire.open(socket));
      return new DaemonManager(
        createClient(channel, FileSystemService),
        createClient(channel, GitService),
        createClient(channel, PluginService),
        createClient(channel, ProjectService),
        createClient(channel, SettingsService),
        createClient(channel, TerminalService),
      );
    },
    staleTime: 'static',
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
}
