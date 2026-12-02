import type { Daemon } from '@elsewise/plugin';

/**
 * The daemons.
 */
export interface Daemons {
  /**
   * Returns the daemon with `id`.
   */
  get(id: string): Promise<Daemon>;
}
