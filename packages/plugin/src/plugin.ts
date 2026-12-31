import type { PluginId } from './manifest';

/**
 * The plugin's information which is passed to a plugin main module's default export function.
 */
export interface PluginInfo {
  /**
   * The plugin's id.
   */
  readonly id: PluginId;
}
