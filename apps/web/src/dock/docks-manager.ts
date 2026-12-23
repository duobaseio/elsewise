import { isEqual } from '@elsewise/core';
import {
  type ContextMenuGroup,
  type CustomPanelSource,
  DEFAULT_PANEL_MENU,
  DEFAULT_PANEL_SOURCES,
  type Disposable,
  type Dock,
  type Docks,
  type Panel,
  type PanelMenuGroup,
  type PanelMenuItem,
  type PanelMenuSubmenuItem,
  type Scope,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import type { DockviewApi } from 'dockview-react';
import { reaction } from 'mobx';
import { useCallback, useSyncExternalStore } from 'react';
import { useApplicationManager } from '@/application-context';
import type { ApplicationManager } from '@/application-manager';
import { GroupSet } from '@/collection/group-set';
import { DEFAULT_CONTEXT_MENU } from './default-context-menu';
import { DockManager } from './dock-manager';
import type { PanelComponent } from './panel-component';

const DEFAULT_PANEL_MENU_GROUPS: readonly PanelMenuGroup[] = [
  {
    id: DEFAULT_PANEL_MENU.terminals.id,
    order: DEFAULT_PANEL_MENU.terminals.order,
    items: [{ order: DEFAULT_PANEL_MENU.terminals.items.terminal, source: DEFAULT_PANEL_SOURCES.terminal }],
  },
];

/**
 * The docks, of which only the shown workspace's exists.
 */
export class DocksManager implements Docks {
  active: DockManager | null = null;
  readonly #openListeners = new Set<(dock: Dock, panel: Panel) => void>();
  readonly #closeListeners = new Set<(dock: Dock, panel: Panel) => void>();
  readonly #changeListeners = new Set<(dock: Dock | null) => void>();
  readonly #sourceListeners = new Set<() => void>();
  #currentSources: readonly CustomPanelSource[] = [];
  #pendingPanelSources = true;
  readonly #menuListeners = new Set<() => void>();
  readonly #menu = new GroupSet<PanelMenuItem | PanelMenuSubmenuItem>(DEFAULT_PANEL_MENU_GROUPS, 'Panel menu');
  readonly #contextMenuListeners = new Set<() => void>();
  readonly #contextMenus = new GroupSet(DEFAULT_CONTEXT_MENU, 'Context menu');
  #attached: DockManager | null = null;
  #addedComponents: readonly (readonly PanelComponent[])[] = [];
  #currentComponents: readonly PanelComponent[] = [];
  readonly #focusListeners = new Set<() => void>();
  #currentFocusRequest: { readonly panel: string; readonly monotonic: number } | null = null;
  readonly #application: ApplicationManager;

  constructor(application: ApplicationManager) {
    this.#application = application;
    // TODO: Remove once the panel menu and context menu are exposed as signals.
    reaction(
      () => this.#menu.groups.get(),
      () => this.#notify(this.#menuListeners),
    );
    reaction(
      () => this.#contextMenus.groups.get(),
      () => this.#notify(this.#contextMenuListeners),
    );
    reaction(
      () => application.projects.workspaces.active.get(),
      () => this.#update(),
    );
  }

  /**
   * The panel components, in order of addition.
   */
  get panelComponents(): readonly PanelComponent[] {
    return this.#currentComponents;
  }

  addPanelComponents(components: readonly PanelComponent[]): Disposable {
    const added = [...components];
    this.#addedComponents = [...this.#addedComponents, added];
    this.#currentComponents = this.#addedComponents.flat();
    return () => {
      this.#addedComponents = this.#addedComponents.filter((other) => other !== added);
      this.#currentComponents = this.#addedComponents.flat();
    };
  }

  /**
   * The sources of custom panels, in order of addition.
   */
  get panelSources(): readonly CustomPanelSource[] {
    return this.#currentSources;
  }

  addPanelSources(scope: Scope, sources: readonly CustomPanelSource[]): void {
    if (scope.disposed) {
      return;
    }

    const added: CustomPanelSource[] = [];
    for (const source of sources) {
      if (!source.id.startsWith('@') || !source.id.includes('/')) {
        console.warn(`Panel source ${source.id} is not namespaced`);
      } else if ([...this.#currentSources, ...added].some((other) => other.id === source.id)) {
        console.warn(`Panel source ${source.id} already exists`);
      } else {
        added.push(source);
      }
    }

    this.#currentSources = [...this.#currentSources, ...added];
    this.#notify(this.#sourceListeners);
    scope.add(() => {
      this.#currentSources = this.#currentSources.filter((source) => !added.includes(source));
      this.#attached?.closeCustomPanels(added.map((source) => source.id));
      this.#notify(this.#sourceListeners);
    });
  }

  /**
   * The panel menu's groups, one per id, in order of first addition.
   */
  get panelMenu(): readonly PanelMenuGroup[] {
    return this.#menu.groups.get();
  }

  addPanelMenu(scope: Scope, groups: readonly PanelMenuGroup[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#menu.add(groups));
  }

  /**
   * The context menu's groups, one per id, in order of first addition.
   */
  get contextMenu(): readonly ContextMenuGroup[] {
    return this.#contextMenus.groups.get();
  }

  addContextMenu(scope: Scope, groups: readonly ContextMenuGroup[]): void {
    if (scope.disposed) {
      return;
    }

    scope.add(this.#contextMenus.add(groups));
  }

  /**
   * The panel that was last asked to take the focus, with a count that tells one request from the next.
   */
  get focusRequest(): { readonly panel: string; readonly monotonic: number } | null {
    return this.#currentFocusRequest;
  }

  /**
   * Asks the panel with `id` to take the focus.
   */
  requestPanelFocus(id: string) {
    this.#currentFocusRequest = { panel: id, monotonic: (this.#currentFocusRequest?.monotonic ?? 0) + 1 };
    this.#notify(this.#focusListeners);
  }

  /**
   * Attaches the dockview that shows `workspace`.
   *
   * Returns its dock, which is not active until the workspace is.
   */
  attach(workspace: WorkspaceId, view: DockviewApi): DockManager {
    this.#attached?.dispose();
    const dock = new DockManager(
      workspace,
      view,
      this.#application,
      (panel) => {
        if (this.active === dock) {
          this.#notify(this.#openListeners, dock, panel);
        }
      },
      (panel) => {
        if (this.active === dock) {
          this.#notify(this.#closeListeners, dock, panel);
        }
      },
      () => {
        if (this.active === dock) {
          this.#notify(this.#changeListeners, dock);
        }
      },
    );
    this.#attached = dock;
    if (!this.#pendingPanelSources) {
      dock.closeSourcelessPanels();
    }
    if (dock.activePanel !== null) {
      this.requestPanelFocus(dock.activePanel.id);
    }
    this.#update();
    return dock;
  }

  detach(dock: DockManager) {
    dock.dispose();
    if (this.#attached === dock) {
      this.#attached = null;
      this.#update();
    }
  }

  /**
   * Points the file panels at or under `source` in `workspace` to `destination`.
   */
  moveFiles(workspace: WorkspaceId, source: string, destination: string) {
    if (isEqual(this.#attached?.workspaceId, workspace)) {
      this.#attached?.moveFiles(source, destination);
    }
  }

  // There is a slight gap between when the dock manager is attached and workspaces.active is updated.
  #update() {
    const dock =
      this.#attached !== null &&
      isEqual(this.#application.projects.workspaces.active.get()?.id, this.#attached.workspaceId)
        ? this.#attached
        : null;
    if (this.active !== dock) {
      this.active = dock;
      this.#notify(this.#changeListeners, dock);
    }
  }

  #notify<T extends unknown[]>(listeners: Set<(...parameters: T) => void>, ...parameters: T) {
    for (const listener of listeners) {
      try {
        listener(...parameters);
      } catch (error) {
        console.error('Dock listener failed', error);
      }
    }
  }

  /**
   * Closes the custom panels with unknown sources. Should be called after all sources are initially loaded.
   */
  closeSourcelessPanels() {
    this.#pendingPanelSources = false;
    this.#attached?.closeSourcelessPanels();
  }

  /**
   * Calls `listener` when a source of custom panels is added or removed.
   */
  onPanelSourcesChange(listener: () => void): Disposable {
    this.#sourceListeners.add(listener);
    return () => {
      this.#sourceListeners.delete(listener);
    };
  }

  /**
   * Calls `listener` when the panel menu's groups change.
   */
  onPanelMenuChange(listener: () => void): Disposable {
    this.#menuListeners.add(listener);
    return () => {
      this.#menuListeners.delete(listener);
    };
  }

  /**
   * Calls `listener` when the context menu's groups change.
   */
  onContextMenuChange(listener: () => void): Disposable {
    this.#contextMenuListeners.add(listener);
    return () => {
      this.#contextMenuListeners.delete(listener);
    };
  }

  /**
   * Calls `listener` when a panel is asked to take the focus.
   */
  onFocusRequestChange(listener: () => void): Disposable {
    this.#focusListeners.add(listener);
    return () => {
      this.#focusListeners.delete(listener);
    };
  }

  /**
   * Calls `listener` with each panel that opens, and its dock.
   */
  onPanelOpen(listener: (dock: Dock, panel: Panel) => void): Disposable {
    this.#openListeners.add(listener);
    return () => {
      this.#openListeners.delete(listener);
    };
  }

  /**
   * Calls `listener` with each panel that closes, and its dock.
   */
  onPanelClose(listener: (dock: Dock, panel: Panel) => void): Disposable {
    this.#closeListeners.add(listener);
    return () => {
      this.#closeListeners.delete(listener);
    };
  }

  /**
   * Calls `listener` with the active dock when another becomes active or it changes.
   */
  onChange(listener: (dock: Dock | null) => void): Disposable {
    this.#changeListeners.add(listener);
    return () => {
      this.#changeListeners.delete(listener);
    };
  }
}

export function usePanelSources(): readonly CustomPanelSource[] {
  const { docks } = useApplicationManager();
  const subscribe = useCallback((listener: () => void) => docks.onPanelSourcesChange(listener), [docks]);
  return useSyncExternalStore(subscribe, () => docks.panelSources);
}

export function usePanelMenu(): readonly PanelMenuGroup[] {
  const { docks } = useApplicationManager();
  const subscribe = useCallback((listener: () => void) => docks.onPanelMenuChange(listener), [docks]);
  return useSyncExternalStore(subscribe, () => docks.panelMenu);
}

export function useDockContextMenu(): readonly ContextMenuGroup[] {
  const { docks } = useApplicationManager();
  const subscribe = useCallback((listener: () => void) => docks.onContextMenuChange(listener), [docks]);
  return useSyncExternalStore(subscribe, () => docks.contextMenu);
}

export function useFocusRequest(): DocksManager['focusRequest'] {
  const { docks } = useApplicationManager();
  const subscribe = useCallback((listener: () => void) => docks.onFocusRequestChange(listener), [docks]);
  return useSyncExternalStore(subscribe, () => docks.focusRequest);
}
