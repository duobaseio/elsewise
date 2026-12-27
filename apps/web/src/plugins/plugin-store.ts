import type {
  InstalledFrontendPlugin,
  LoadedFileIcons,
  LoadedFileIconTheme,
  LoadedSystemIconTheme,
} from '@elsewise/bridge';
import { type EnabledSnapshot, type InvalidPlugin, PluginResolver, type PluginSnapshot } from '@elsewise/core';
import type { Keymap, Plugin as PluginImplementation, TerminalView, Theme } from '@elsewise/frontend-plugin';
import type { DisposableScope, Scope } from '@elsewise/otherwise';
import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import { fileIconWarnings } from '@/appearance/file-icons';
import type { ApplicationManager } from '@/application-manager';

export type Plugin = PluginSnapshot<EnabledPlugin>;

interface EnabledPlugin extends EnabledSnapshot {
  readonly themes: readonly { readonly id: string; readonly theme: Theme }[];
  readonly keymaps: readonly { readonly id: string; readonly keymap: Keymap }[];
  readonly systemIconThemes: readonly { readonly id: string; readonly theme: LoadedSystemIconTheme }[];
  readonly fileIconThemes: readonly { readonly id: string; readonly theme: LoadedFileIconTheme }[];
  readonly fileIcons: LoadedFileIcons;
}

/**
 * The installed plugins, loaded through the bridge, whose frontend parts run in the app.
 */
export class PluginStore extends PluginResolver<
  InstalledFrontendPlugin,
  ApplicationManager,
  PluginImplementation,
  EnabledPlugin
> {
  protected readonly part = 'frontend';

  protected get version(): string | undefined {
    return window.bridge?.version;
  }

  protected installed(): Promise<(InstalledFrontendPlugin | InvalidPlugin)[]>;
  protected installed(id: string): Promise<InstalledFrontendPlugin | InvalidPlugin | undefined>;
  protected async installed(
    id?: string,
  ): Promise<(InstalledFrontendPlugin | InvalidPlugin)[] | InstalledFrontendPlugin | InvalidPlugin | undefined> {
    return id === undefined ? ((await window.bridge?.plugins?.list()) ?? []) : window.bridge?.plugins?.get(id);
  }

  protected override onLoad(id: string, plugin: InstalledFrontendPlugin): void {
    for (const theme of plugin.themes) {
      if ('error' in theme) {
        console.error(`Plugin ${id}'s theme ${theme.id} failed to load: ${theme.error}`);
      }
    }

    for (const keymap of plugin.keymaps) {
      if ('error' in keymap) {
        console.error(`Plugin ${id}'s keymap ${keymap.id} failed to load: ${keymap.error}`);
      }
    }

    for (const theme of plugin.systemIconThemes) {
      if ('error' in theme) {
        console.error(`Plugin ${id}'s system icon theme ${theme.id} failed to load: ${theme.error}`);
      }
    }

    for (const theme of plugin.fileIconThemes) {
      if ('error' in theme) {
        console.error(`Plugin ${id}'s file icon theme ${theme.id} failed to load: ${theme.error}`);
      } else {
        for (const warning of fileIconWarnings(theme.theme)) {
          console.warn(`Plugin ${id}'s file icon theme ${theme.id}: ${warning}`);
        }
      }
    }

    if ('error' in plugin.fileIcons) {
      console.error(`Plugin ${id}'s file icons failed to load: ${plugin.fileIcons.error}`);
    } else {
      for (const warning of fileIconWarnings(plugin.fileIcons.icons)) {
        console.warn(`Plugin ${id}'s file icons: ${warning}`);
      }
    }
  }

  protected onEnable(
    scope: Scope,
    listeners: Scope,
    id: string,
    plugin: PluginImplementation,
    application: ApplicationManager,
  ): void {
    if (plugin.onBrightnessChange) {
      listeners.add(
        application.appearance.onBrightnessChange((brightness) =>
          this.call(id, 'onBrightnessChange', () => plugin.onBrightnessChange?.(application, brightness)),
        ),
      );
    }

    if (plugin.onThemeChange) {
      listeners.add(
        application.appearance.onThemeChange((theme) =>
          this.call(id, 'onThemeChange', () => plugin.onThemeChange?.(application, theme)),
        ),
      );
    }

    if (plugin.onKeymapChange) {
      listeners.add(
        application.commands.onKeymapChange((keymap) =>
          this.call(id, 'onKeymapChange', () => plugin.onKeymapChange?.(application, keymap)),
        ),
      );
    }

    if (plugin.onFrontendSettingsChange) {
      listeners.add(
        application.settings.onFrontendChange((settings) =>
          this.call(id, 'onFrontendSettingsChange', () => plugin.onFrontendSettingsChange?.(application, settings)),
        ),
      );
    }

    if (plugin.onDaemonSettingsChange) {
      listeners.add(
        application.settings.onDaemonChange((daemon, settings) =>
          this.call(id, 'onDaemonSettingsChange', () => plugin.onDaemonSettingsChange?.(application, daemon, settings)),
        ),
      );
    }

    if (plugin.onPluginFrontendSettingsChange) {
      listeners.add(
        application.settings.onPluginFrontendChange((changed, settings) => {
          if (changed === id) {
            this.call(id, 'onPluginFrontendSettingsChange', () =>
              plugin.onPluginFrontendSettingsChange?.(application, settings),
            );
          }
        }),
      );
    }

    if (plugin.onWorkspaceChange) {
      listeners.add(
        application.projects.workspaces.onActiveChange((workspace) =>
          this.call(id, 'onWorkspaceChange', () => plugin.onWorkspaceChange?.(application, workspace)),
        ),
      );
    }

    if (plugin.onTerminalOpen || plugin.onTerminalClose) {
      const scopes = new Map<TerminalView['terminal'], DisposableScope>();
      listeners.add(
        application.terminals.onOpen((view) => {
          const child = scope.child();
          scopes.set(view.terminal, child);
          this.call(id, 'onTerminalOpen', () => plugin.onTerminalOpen?.(child, application, view));
        }),
      );
      listeners.add(
        application.terminals.onClose((view) => {
          this.call(id, 'onTerminalClose', () => plugin.onTerminalClose?.(application, view));
          void scopes.get(view.terminal)?.dispose();
          scopes.delete(view.terminal);
        }),
      );
    }

    if (plugin.onTerminalChange) {
      listeners.add(
        application.terminals.onSessionChange((view) =>
          this.call(id, 'onTerminalChange', () => plugin.onTerminalChange?.(application, view)),
        ),
      );
    }

    if (plugin.onPanelOpen) {
      listeners.add(
        application.docks.onPanelOpen((dock, panel) =>
          this.call(id, 'onPanelOpen', () => plugin.onPanelOpen?.(application, dock, panel)),
        ),
      );
    }

    if (plugin.onPanelClose) {
      listeners.add(
        application.docks.onPanelClose((dock, panel) =>
          this.call(id, 'onPanelClose', () => plugin.onPanelClose?.(application, dock, panel)),
        ),
      );
    }

    if (plugin.onDockChange) {
      listeners.add(
        application.docks.onChange((dock) =>
          this.call(id, 'onDockChange', () => plugin.onDockChange?.(application, dock)),
        ),
      );
    }
  }

  protected describe(plugin: InstalledFrontendPlugin, snapshot: EnabledSnapshot): EnabledPlugin {
    return {
      ...snapshot,
      themes: plugin.themes.flatMap((theme) => ('error' in theme ? [] : [theme])),
      keymaps: plugin.keymaps.flatMap((keymap) => ('error' in keymap ? [] : [keymap])),
      systemIconThemes: plugin.systemIconThemes.flatMap((theme) => ('error' in theme ? [] : [theme])),
      fileIconThemes: plugin.fileIconThemes.flatMap((theme) => ('error' in theme ? [] : [theme])),
      fileIcons: 'error' in plugin.fileIcons ? {} : plugin.fileIcons.icons,
    };
  }
}

export const PluginStoreContext = createContext<PluginStore | null>(null);

export function usePluginStore(): PluginStore;
export function usePluginStore<T>(select: (plugins: PluginStore) => T): T;
export function usePluginStore<T>(select?: (plugins: PluginStore) => T): PluginStore | T {
  const plugins = useContext(PluginStoreContext);
  if (plugins === null) {
    throw new Error('Missing PluginStoreContext');
  }

  const subscribe = useCallback((listener: () => void) => plugins.onChange(listener), [plugins]);
  const snapshot = () => (select === undefined ? plugins : select(plugins));
  // A server render, as in the hooks' Node tests, reads the same snapshot.
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
