import type { DaemonSettings } from './daemon-settings';

/**
 * A daemon.
 */
export interface Daemon {
  /**
   * The daemon's settings.
   */
  readonly settings: DaemonSettings;
}
