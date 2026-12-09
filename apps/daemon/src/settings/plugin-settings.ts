import path from 'node:path';
import { PluginId } from '@elsewise/daemon-plugin';
import { Code, TransportError } from '@elsewise/transport';

// TODO: This might be inlined back into service if project/settings is moved into settings service.

/**
 * Returns `plugin`'s settings file in `folder`, which holds the plugins' settings.
 *
 * Fails with INVALID_ARGUMENT if `plugin` is not a plugin's id.
 */
export function pluginSettingsFile(folder: string, plugin: string): string {
  const id = PluginId.safeParse(plugin);
  if (!id.success) {
    throw new TransportError(Code.INVALID_ARGUMENT, `"${plugin}" is not a plugin's id`);
  }

  return path.join(folder, id.data, 'settings.json');
}
