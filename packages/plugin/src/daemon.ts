import type { DaemonSettings } from './daemon-settings';

/**
 * A daemon.
 */
export interface Daemon {
  /**
   * The daemon's current settings.
   */
  readonly settings: DaemonSettings;
}
