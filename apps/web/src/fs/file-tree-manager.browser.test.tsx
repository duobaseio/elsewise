import { create } from '@bufbuild/protobuf';
import type { WorkspaceId } from '@elsewise/frontend-plugin';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router';
import { testApplication } from '@test/application';
import { reaction } from 'mobx';
import { describe, expect, test, vi } from 'vitest';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { WorkspaceSchema } from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import { ProjectManager } from '@/projects/project-manager';
import { workspacesQuery } from '@/projects/workspace-manager';

const WORKSPACE: WorkspaceId = { daemon: 'local', project: 'p', workspace: 'w' };
const OTHER: WorkspaceId = { ...WORKSPACE, workspace: 'other' };
const REDIRECTED: WorkspaceId = { ...WORKSPACE, workspace: 'redirected' };

describe('reveal', () => {
  // A file tree whose project has every workspace, with the workspace shown. The redirected one leads back to it.
  async function shown() {
    const workspaces = [WORKSPACE, OTHER, REDIRECTED].map(({ project, workspace }) =>
      create(WorkspaceSchema, { projectId: project, id: workspace, name: workspace }),
    );
    const client = new QueryClient();
    client.setQueryData(daemonQuery(WORKSPACE.daemon).queryKey, {
      projects: { getWorkspaces: async () => ({ workspaces }) },
    } as unknown as DaemonManager);
    client.setQueryData(workspacesQuery(WORKSPACE.daemon, WORKSPACE.project).queryKey, workspaces);
    const root = createRootRoute();
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({
          getParentRoute: () => root,
          path: '/$daemon/$project/$workspace',
          beforeLoad: ({ params }) => {
            if (params.workspace === REDIRECTED.workspace) {
              throw redirect({ to: '/$daemon/$project/$workspace', params: WORKSPACE });
            }
          },
        }),
      ]),
      history: createMemoryHistory(),
    });
    const projects = new ProjectManager(client, new DaemonsManager(client), router);
    const { fileTree } = testApplication({ router, projects });
    await router.navigate({ to: `/${WORKSPACE.daemon}/${WORKSPACE.project}/${WORKSPACE.workspace}` });
    await router.load();
    await vi.waitFor(() => expect(projects.workspaces.active.get()?.id).toEqual(WORKSPACE));
    return { fileTree, router };
  }

  test('waits for file tree', async () => {
    const { fileTree } = await shown();
    const settled = vi.fn();

    const revealed = fileTree.reveal(WORKSPACE, 'src/a.ts');
    void revealed.then(settled);
    await vi.waitFor(() => expect(fileTree.revealing.get()).toMatchObject({ workspace: WORKSPACE, path: 'src/a.ts' }));
    expect(settled).not.toHaveBeenCalled();
    fileTree.revealing.get()?.resolve(true);

    await expect(revealed).resolves.toBe(true);
  });

  test('focuses unless told otherwise', async () => {
    const { fileTree } = await shown();

    void fileTree.reveal(WORKSPACE, 'a.ts');
    await vi.waitFor(() => expect(fileTree.revealing.get()?.focus).toBe(true));
    void fileTree.reveal(WORKSPACE, 'b.ts', { focus: false });

    await vi.waitFor(() => expect(fileTree.revealing.get()).toMatchObject({ path: 'b.ts', focus: false }));
  });

  test('calls listener with path to reveal', async () => {
    const { fileTree } = await shown();
    const listener = vi.fn();
    reaction(
      () => fileTree.revealing.get(),
      (revealing) => listener(revealing),
    );

    void fileTree.reveal(WORKSPACE, 'a.ts');

    await vi.waitFor(() => expect(listener).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ path: 'a.ts' })));
  });

  test('shows other workspace', async () => {
    const { fileTree, router } = await shown();

    void fileTree.reveal(OTHER, 'a.ts');

    await vi.waitFor(() => expect(fileTree.revealing.get()?.workspace).toEqual(OTHER));
    expect(router.state.location.pathname).toBe('/local/p/other');
  });

  test('stays on shown workspace', async () => {
    const { fileTree, router } = await shown();
    const navigate = vi.spyOn(router, 'navigate');

    void fileTree.reveal(WORKSPACE, 'a.ts');

    await vi.waitFor(() => expect(fileTree.revealing.get()).not.toBeNull());
    expect(navigate).not.toHaveBeenCalled();
  });

  test('returns false for unknown workspace', async () => {
    const { fileTree } = await shown();

    await expect(fileTree.reveal({ ...WORKSPACE, workspace: 'gone' }, 'a.ts')).resolves.toBe(false);
    expect(fileTree.revealing.get()).toBeNull();
  });

  test('returns false for replaced reveal', async () => {
    const { fileTree } = await shown();
    const first = fileTree.reveal(WORKSPACE, 'a.ts');
    await vi.waitFor(() => expect(fileTree.revealing.get()).not.toBeNull());

    void fileTree.reveal(WORKSPACE, 'b.ts');

    await expect(first).resolves.toBe(false);
  });

  test('returns false for redirected navigation', async () => {
    const { fileTree } = await shown();

    await expect(fileTree.reveal(REDIRECTED, 'a.ts')).resolves.toBe(false);
    expect(fileTree.revealing.get()).toBeNull();
  });

  test('returns false once other workspace is shown', async () => {
    const { fileTree, router } = await shown();
    const revealed = fileTree.reveal(WORKSPACE, 'a.ts');
    await vi.waitFor(() => expect(fileTree.revealing.get()).not.toBeNull());

    await router.navigate({ to: `/${OTHER.daemon}/${OTHER.project}/${OTHER.workspace}` });

    await expect(revealed).resolves.toBe(false);
    expect(fileTree.revealing.get()).toBeNull();
  });
});
