import {
  type ContextMenuGroup,
  type CustomPanelSource,
  DEFAULT_PANEL_MENU,
  DEFAULT_PANEL_SOURCES,
  type Dock,
  type Docks,
  type Panel,
  type PanelMenuGroup,
  type PanelMenuItem,
  type PanelMenuSubmenuItem,
  useWatch,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import {
  type Disposable,
  isEqual,
  type Listenable,
  Notifier,
  type Scope,
  type ValueListenable,
  ValueNotifier,
} from '@elsewise/otherwise';
import type { DockviewApi } from 'dockview-react';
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
  readonly #panelOpen = new Notifier<DockPanel>();
  readonly #panelClose = new Notifier<DockPanel>();
  readonly #change = new Notifier<Dock | null>();
  readonly #currentSources = new ValueNotifier<readonly CustomPanelSource[]>([]);
  #pendingPanelSources = true;
  readonly #menu = new GroupSet<PanelMenuItem | PanelMenuSubmenuItem>(DEFAULT_PANEL_MENU_GROUPS, 'Panel menu');
  readonly #contextMenus = new GroupSet(DEFAULT_CONTEXT_MENU, 'Context menu');
  #attached: DockManager | null = null;
  #addedComponents: readonly (readonly PanelComponent[])[] = [];
  #currentComponents: readonly PanelComponent[] = [];
  readonly #currentFocusRequest = new ValueNotifier<{ readonly panel: string; readonly monotonic: number } | null>(
    null,
  );
  readonly #application: ApplicationManager;

  constructor(application: ApplicationManager) {
    this.#application = application;
    application.projects.workspaces.onActiveChange(() => this.#update());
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
  get panelSources(): ValueListenable<readonly CustomPanelSource[]> {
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
      } else if ([...this.#currentSources.peek(), ...added].some((other) => other.id === source.id)) {
        console.warn(`Panel source ${source.id} already exists`);
      } else {
        added.push(source);
      }
    }

    this.#currentSources.set([...this.#currentSources.peek(), ...added]);
    scope.add(() => {
      this.#currentSources.set(this.#currentSources.peek().filter((source) => !added.includes(source)));
      this.#attached?.closeCustomPanels(added.map((source) => source.id));
    });
  }

  /**
   * The panel menu's groups, one per id, in order of first addition.
   */
  get panelMenu(): ValueListenable<readonly PanelMenuGroup[]> {
    return this.#menu.groups;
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
  get contextMenu(): ValueListenable<readonly ContextMenuGroup[]> {
    return this.#contextMenus.groups;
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
  get focusRequest(): ValueListenable<{ readonly panel: string; readonly monotonic: number } | null> {
    return this.#currentFocusRequest;
  }

  /**
   * Asks the panel with `id` to take the focus.
   */
  requestPanelFocus(id: string) {
    this.#currentFocusRequest.set({ panel: id, monotonic: (this.#currentFocusRequest.peek()?.monotonic ?? 0) + 1 });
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
          this.#panelOpen.notify({ dock, panel });
        }
      },
      (panel) => {
        if (this.active === dock) {
          this.#panelClose.notify({ dock, panel });
        }
      },
      () => {
        if (this.active === dock) {
          this.#change.notify(dock);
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
      this.#attached !== null && isEqual(this.#application.projects.workspaces.active?.id, this.#attached.workspaceId)
        ? this.#attached
        : null;
    if (this.active !== dock) {
      this.active = dock;
      this.#change.notify(dock);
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
   * Notifies of each panel that opens, and its dock.
   */
  get onPanelOpen(): Listenable<DockPanel> {
    return this.#panelOpen;
  }

  /**
   * Notifies of each panel that closes, and its dock.
   */
  get onPanelClose(): Listenable<DockPanel> {
    return this.#panelClose;
  }

  /**
   * Notifies of the active dock when another becomes active or it changes.
   */
  get onChange(): Listenable<Dock | null> {
    return this.#change;
  }
}

/**
 * A panel and its dock.
 */
export interface DockPanel {
  readonly dock: Dock;
  readonly panel: Panel;
}

export function usePanelSources(): readonly CustomPanelSource[] {
  return useWatch(useApplicationManager().docks.panelSources);
}

export function useFocusRequest(): { readonly panel: string; readonly monotonic: number } | null {
  return useWatch(useApplicationManager().docks.focusRequest);
}
