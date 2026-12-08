import type { Daemon, DaemonSettings, Disposable } from '@elsewise/daemon-plugin';

/**
 * The daemon as the plugins in the plugin host see it.
 */
export class DaemonManager implements Daemon {
  private readonly listeners = new Set<(settings: DaemonSettings) => void>();
  private current: DaemonSettings;

  constructor(settings: DaemonSettings) {
    this.current = settings;
  }

  get settings(): DaemonSettings {
    return this.current;
  }

  /**
   * Sets the daemon's settings and calls the listeners.
   */
  set settings(settings: DaemonSettings) {
    this.current = settings;
    for (const listener of this.listeners) {
      try {
        listener(settings);
      } catch (error) {
        console.error('Daemon settings listener failed', error);
      }
    }
  }

  onSettingsChange(listener: (settings: DaemonSettings) => void): Disposable {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
