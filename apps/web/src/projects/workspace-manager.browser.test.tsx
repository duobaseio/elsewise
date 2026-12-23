import { create } from '@bufbuild/protobuf';
import type { WorkspaceId } from '@elsewise/frontend-plugin';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { reaction } from 'mobx';
import { describe, expect, test, vi } from 'vitest';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import { WorkspaceSchema } from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import { WorkspaceManager, workspacesQuery } from '@/projects/workspace-manager';

const MAIN: WorkspaceId = { daemon: 'local', project: 'elsewise', workspace: 'singapore' };
const DHAKA: WorkspaceId = { daemon: 'local', project: 'elsewise', workspace: 'dhaka' };

function setup() {
  const workspaceMessages = [
    create(WorkspaceSchema, { projectId: 'elsewise', id: 'singapore', name: 'Singapore', main: true }),
    create(WorkspaceSchema, { projectId: 'elsewise', id: 'dhaka', name: 'Dhaka' }),
  ];
  const deleteWorkspaces = vi.fn(async () => ({ failures: [] as { message: string }[] }));
  const getWorkspaces = vi.fn(async () => ({ workspaces: workspaceMessages }));
  const client = new QueryClient();
  const daemons = new DaemonsManager(client);
  client.setQueryData(daemonQuery('local').queryKey, {
    projects: { deleteWorkspaces, getWorkspaces },
  } as unknown as DaemonManager);
  client.setQueryData(workspacesQuery('local', 'elsewise').queryKey, workspaceMessages);
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: '/$daemon/$project/$workspace' })]),
    history: createMemoryHistory(),
  });
  const workspaces = new WorkspaceManager(client, daemons, router);
  const show = async (workspace: WorkspaceId) => {
    await router.navigate({ to: `/${workspace.daemon}/${workspace.project}/${workspace.workspace}` });
    await router.load();
    await vi.waitFor(() => expect(workspaces.active.get()?.id).toEqual(workspace));
  };
  return { workspaces, client, router, show, deleteWorkspaces };
}

describe('get', () => {
  test('returns workspace', async () => {
    const { workspaces } = setup();

    expect((await workspaces.get(DHAKA))?.id).toEqual(DHAKA);
  });

  test('returns null for unknown workspace', async () => {
    const { workspaces } = setup();

    expect(await workspaces.get({ ...MAIN, workspace: 'gone' })).toBeNull();
  });
});

describe('status', () => {
  test('stays partial until every status completes', () => {
    const { workspaces } = setup();
    const a = workspaces.addStatus(DHAKA, 'running');
    const b = workspaces.addStatus(DHAKA, 'running');
    expect(workspaces.status(DHAKA)).toBe('running');

    a.set('complete');
    expect(workspaces.status(DHAKA)).toBe('partial');

    b.set('complete');
    expect(workspaces.status(DHAKA)).toBe('complete');
  });

  test('completes when rest dispose', () => {
    const { workspaces } = setup();
    workspaces.addStatus(DHAKA, 'complete');
    workspaces.addStatus(DHAKA, 'running').dispose();

    expect(workspaces.status(DHAKA)).toBe('complete');
  });

  test('idles when only status disposes', () => {
    const { workspaces } = setup();
    workspaces.addStatus(DHAKA, 'running').dispose();

    expect(workspaces.status(DHAKA)).toBe('idle');
  });

  test('ignores idle statuses', () => {
    const { workspaces } = setup();
    workspaces.addStatus(DHAKA, 'complete');
    workspaces.addStatus(DHAKA, 'idle');

    expect(workspaces.status(DHAKA)).toBe('complete');
  });

  test('ignores other workspaces', () => {
    const { workspaces } = setup();
    workspaces.addStatus(MAIN, 'running');

    expect(workspaces.status(DHAKA)).toBe('idle');
  });

  test('clears complete once shown', async () => {
    const { workspaces, show } = setup();
    workspaces.addStatus(DHAKA, 'complete');

    await show(DHAKA);

    expect(workspaces.status(DHAKA)).toBe('idle');
  });

  test('skips complete while shown', async () => {
    const { workspaces, show } = setup();
    await show(DHAKA);
    const status = workspaces.addStatus(DHAKA, 'running');

    status.set('complete');

    expect(workspaces.status(DHAKA)).toBe('idle');
  });

  test('ignores set after dispose', () => {
    const { workspaces } = setup();
    const status = workspaces.addStatus(DHAKA, 'running');
    status.dispose();

    status.set('running');

    expect(workspaces.status(DHAKA)).toBe('idle');
  });

  test('notifies on change', () => {
    const { workspaces } = setup();
    const listener = vi.fn();
    reaction(() => workspaces.status(DHAKA), listener);

    workspaces.addStatus(DHAKA, 'running').set('complete');

    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('resetStatus', () => {
  test('idles complete statuses', () => {
    const { workspaces } = setup();
    workspaces.addStatus(DHAKA, 'complete');

    workspaces.resetStatus(DHAKA);

    expect(workspaces.status(DHAKA)).toBe('idle');
  });

  test('keeps running statuses', () => {
    const { workspaces } = setup();
    workspaces.addStatus(DHAKA, 'complete');
    workspaces.addStatus(DHAKA, 'running');

    workspaces.resetStatus(DHAKA);

    expect(workspaces.status(DHAKA)).toBe('running');
  });

  test('ignores other workspaces', () => {
    const { workspaces } = setup();
    workspaces.addStatus(MAIN, 'complete');

    workspaces.resetStatus(DHAKA);

    expect(workspaces.status(MAIN)).toBe('complete');
  });
});

describe('active', () => {
  test('ignores stale navigation', async () => {
    const { workspaces, client, router, show } = setup();
    const { promise, resolve } = Promise.withResolvers<{ workspaces: unknown[] }>();
    client.setQueryData(daemonQuery('remote').queryKey, {
      projects: { getWorkspaces: () => promise },
    } as unknown as DaemonManager);
    await show(DHAKA);

    await router.navigate({
      to: '/$daemon/$project/$workspace',
      params: { daemon: 'remote', project: 'notes', workspace: 'lisbon' },
    });
    await router.load();
    await show(DHAKA);
    resolve({ workspaces: [create(WorkspaceSchema, { projectId: 'notes', id: 'lisbon', name: 'Lisbon' })] });
    await new Promise((resolve) => setTimeout(resolve));

    expect(workspaces.active.get()?.id).toEqual(DHAKA);
  });

  test('calls listener with shown workspace', async () => {
    const { workspaces, show } = setup();
    const listener = vi.fn();
    reaction(
      () => workspaces.active.get(),
      (active) => listener(active),
    );

    await show(DHAKA);

    expect(listener).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: DHAKA, name: 'Dhaka' }));
  });

  test('calls listener on rename', async () => {
    const { workspaces, client, show } = setup();
    await show(DHAKA);
    const listener = vi.fn();
    reaction(
      () => workspaces.active.get(),
      (active) => listener(active),
    );

    client.setQueryData(workspacesQuery('local', 'elsewise').queryKey, [
      create(WorkspaceSchema, { projectId: 'elsewise', id: 'singapore', name: 'Singapore', main: true }),
      create(WorkspaceSchema, { projectId: 'elsewise', id: 'dhaka', name: 'Dacca' }),
    ]);

    expect(listener).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: DHAKA, name: 'Dacca' }));
  });

  test('calls listener once loaded', async () => {
    const { workspaces, client, router } = setup();
    client.setQueryData(daemonQuery('remote').queryKey, {
      projects: { getWorkspaces: () => Promise.reject(new Error('Offline')) },
    } as unknown as DaemonManager);
    const listener = vi.fn();
    reaction(
      () => workspaces.active.get(),
      (active) => listener(active),
    );
    await router.navigate({
      to: '/$daemon/$project/$workspace',
      params: { daemon: 'remote', project: 'notes', workspace: 'lisbon' },
    });
    await router.load();
    await vi.waitFor(() =>
      expect(client.getQueryState(workspacesQuery('remote', 'notes').queryKey)?.status).toBe('error'),
    );
    await new Promise((resolve) => setTimeout(resolve));

    client.setQueryData(workspacesQuery('remote', 'notes').queryKey, [
      create(WorkspaceSchema, { projectId: 'notes', id: 'lisbon', name: 'Lisbon', main: true }),
    ]);

    expect(listener).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'Lisbon' }));
  });
});

describe('delete', () => {
  test('navigates to main workspace and removes statuses', async () => {
    const { workspaces, router, show, deleteWorkspaces } = setup();
    await show(DHAKA);
    workspaces.addStatus(DHAKA, 'running');

    await workspaces.delete(DHAKA, { deleteFiles: true });

    expect(router.state.location.pathname).toBe('/local/elsewise/singapore');
    expect(workspaces.status(DHAKA)).toBe('idle');
    expect(deleteWorkspaces).toHaveBeenCalledExactlyOnceWith({
      projectId: 'elsewise',
      workspaceIds: ['dhaka'],
      deleteFiles: true,
      deleteBranch: false,
    });
  });

  test('refuses main workspace before closing it', async () => {
    const { workspaces, router, show, deleteWorkspaces } = setup();
    await show(MAIN);

    await expect(workspaces.delete(MAIN)).rejects.toThrow('The main workspace cannot be deleted.');
    expect(router.state.location.pathname).toBe('/local/elsewise/singapore');
    expect(deleteWorkspaces).not.toHaveBeenCalled();
  });

  test('keeps workspace shown when daemon fails to delete it', async () => {
    const { workspaces, router, show, deleteWorkspaces } = setup();
    deleteWorkspaces.mockResolvedValue({ failures: [{ message: 'Busy' }] });
    await show(DHAKA);
    workspaces.addStatus(DHAKA, 'running');

    await expect(workspaces.delete(DHAKA)).rejects.toThrow('Busy');

    expect(router.state.location.pathname).toBe('/local/elsewise/dhaka');
    expect(workspaces.status(DHAKA)).toBe('running');
  });
});
