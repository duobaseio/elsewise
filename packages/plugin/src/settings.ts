import type { Json } from './plugin';

/**
 * A setting's path and its new value.
 */
export interface SettingUpdate {
  /**
   * The setting's path, e.g. `['spelling', 'dictionary']`.
   */
  readonly path: readonly string[];

  /**
   * The setting's new value, or `undefined` to remove the setting.
   */
  readonly value: Json | undefined;
}
