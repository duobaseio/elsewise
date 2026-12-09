import { loadSettings, readJsonSync } from '@elsewise/core/node';
import { DaemonSettings, DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import type { HandlerContext, ServiceImpl } from '@elsewise/transport';
import type { ConfigDirectory } from '../directories';
import type {
  GetPluginSettingsRequest,
  SettingsService,
  UpdatePluginSettingsRequest,
  UpdateSettingsRequest,
  WatchSettingsRequest,
} from '../gen/elsewise/daemon/settings/v1/settings_service_pb';
import { pluginSettingsFile } from './plugin-settings';
import { validateSettingUpdates, writeSettingUpdates } from './updates';

/**
 * The `SettingsService`.
 */
export class SettingsServiceImpl implements ServiceImpl<typeof SettingsService> {
  readonly #directory: ConfigDirectory;
  readonly #observers = new Set<(settings: DaemonSettings) => void>();
  #current: DaemonSettings;

  constructor(directory: ConfigDirectory) {
    this.#directory = directory;
    this.#current = loadSettings(directory.settings, DaemonSettings, DEFAULT_DAEMON_SETTINGS);
  }

  /**
   * The current settings.
   */
  get current(): DaemonSettings {
    return this.#current;
  }

  async *watchSettings(_request: WatchSettingsRequest, { signal }: HandlerContext) {
    let dirty = true;
    let wake: (() => void) | undefined;
    const mark = () => {
      dirty = true;
      wake?.();
    };
    const observer = this.observe(mark);
    signal.addEventListener('abort', mark, { once: true });

    let last: string | undefined;
    try {
      while (!signal.aborted) {
        if (dirty) {
          dirty = false;
          const settings = JSON.stringify(this.#current);
          if (settings !== last) {
            last = settings;
            yield { settings };
          }
          continue;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        wake = undefined;
      }
    } finally {
      signal.removeEventListener('abort', mark);
      observer.close();
    }
  }

  getSettings() {
    return { settings: JSON.stringify(this.#current) };
  }

  updateSettings(request: UpdateSettingsRequest) {
    const raw = writeSettingUpdates(this.#directory.settings, validateSettingUpdates(DaemonSettings, request.updates));
    this.#update(DaemonSettings.safeParse(raw).data ?? DEFAULT_DAEMON_SETTINGS);
    return {};
  }

  getPluginSettings(request: GetPluginSettingsRequest) {
    const settings = readJsonSync(pluginSettingsFile(this.#directory.plugins, request.pluginId));
    return { settings: settings === undefined ? '' : JSON.stringify(settings) };
  }

  updatePluginSettings(request: UpdatePluginSettingsRequest) {
    writeSettingUpdates(
      pluginSettingsFile(this.#directory.plugins, request.pluginId),
      validateSettingUpdates(undefined, request.updates),
    );
    return {};
  }

  /**
   * Calls `observer` with the settings whenever they change until the returned object is closed.
   */
  observe(observer: (settings: DaemonSettings) => void): { close(): void } {
    const registered = (settings: DaemonSettings) => observer(settings);
    this.#observers.add(registered);
    return {
      close: () => {
        this.#observers.delete(registered);
      },
    };
  }

  #update(settings: DaemonSettings): void {
    if (JSON.stringify(settings) === JSON.stringify(this.#current)) {
      return;
    }

    this.#current = settings;
    for (const observer of this.#observers) {
      observer(settings);
    }
  }
}
