import type { Daemon } from '@elsewise/daemon-plugin';
import type { SettingsManager } from './settings-manager';

/**
 * The daemon as the plugins in the plugin host see it.
 */
export class DaemonManager implements Daemon {
  readonly settings: SettingsManager;

  constructor(settings: SettingsManager) {
    this.settings = settings;
  }
}
