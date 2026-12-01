import { create } from '@bufbuild/protobuf';
import { APPLICATION_SCOPE } from '@elsewise/core';
import { DEFAULT_PROJECT_SOURCE_GROUPS, type ProjectSource, type WorkspaceId } from '@elsewise/frontend-plugin';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { type Daemon, daemonQuery } from '@/daemon';
import { Progress_Phase } from '@/gen/elsewise/daemon/git/v1/git_pb';
import {
  CloneProjectResponseSchema,
  CreateProjectResponseSchema,
  ProjectSchema,
  UpdateProjectResponseSchema,
  WorkspaceSchema,
} from '@/gen/elsewise/daemon/project/v1/project_service_pb';
import { ProjectManager, projectsQuery } from '@/projects/project-manager';
import { workspacesQuery } from '@/projects/workspace-manager';

const ELSEWISE = { daemon: 'local', project: 'elsewise' };
const DHAKA: WorkspaceId = { ...ELSEWISE, workspace: 'dhaka' };
const TOKYO: WorkspaceId = { daemon: 'local', project: 'dotfiles', workspace: 'tokyo' };

const First = () => null;
const Second = () => null;

function setup() {
  const elsewise = create(ProjectSchema, { id: 'elsewise', name: 'elsewise', state: { case: 'ok', value: {} } });
  const daemon = {
    getProjects: vi.fn(async () => ({
      projects: [
        elsewise,
        create(ProjectSchema, { id: 'notes', name: 'notes', state: { case: 'missing', value: {} } }),
        create(ProjectSchema, { id: 'old', name: 'old' }),
      ],
    })),
    createProject: vi.fn(async () => create(CreateProjectResponseSchema, { project: elsewise })),
    cloneProject: vi.fn(async function* () {
      yield create(CloneProjectResponseSchema, {
        event: { case: 'progress', value: { phase: Progress_Phase.RECEIVING, percent: 40 } },
      });
      yield create(CloneProjectResponseSchema, { event: { case: 'project', value: elsewise } });
    }),
    updateProject: vi.fn(async () =>
      create(UpdateProjectResponseSchema, { project: { ...elsewise, name: 'Elsewise' } }),
    ),
    deleteProjects: vi.fn(async () => ({ failures: [] as { message: string }[] })),
    getWorkspaces: vi.fn(() => new Promise<never>(() => {})),
  };
  const client = new QueryClient();
  client.setQueryData(daemonQuery('local').queryKey, { projects: daemon } as unknown as Daemon);
  client.setQueryData(workspacesQuery('local', 'elsewise').queryKey, [
    create(WorkspaceSchema, { projectId: 'elsewise', id: 'singapore', name: 'Singapore', main: true }),
    create(WorkspaceSchema, { projectId: 'elsewise', id: 'dhaka', name: 'Dhaka' }),
  ]);
  client.setQueryData(workspacesQuery('local', 'dotfiles').queryKey, [
    create(WorkspaceSchema, { projectId: 'dotfiles', id: 'tokyo', name: 'Tokyo', main: true }),
  ]);
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: '/$daemon/$project/$workspace' })]),
    history: createMemoryHistory(),
  });
  const projects = new ProjectManager(client, router);
  const show = async (workspace: WorkspaceId) => {
    await router.navigate({ to: `/${workspace.daemon}/${workspace.project}/${workspace.workspace}` });
    await router.load();
    await vi.waitFor(() => expect(projects.workspaces.active?.id).toEqual(workspace));
  };
  return { projects, client, router, daemon, show };
}

describe('list', () => {
  test('converts states, unset as broken', async () => {
    const { projects } = setup();

    expect(await projects.list('local')).toEqual([
      { id: ELSEWISE, name: 'elsewise', state: 'ok', absolutePath: '' },
      { id: { daemon: 'local', project: 'notes' }, name: 'notes', state: 'missing', absolutePath: '' },
      { id: { daemon: 'local', project: 'old' }, name: 'old', state: 'broken', absolutePath: '' },
    ]);
  });
});

describe('get', () => {
  test('returns project', async () => {
    const { projects } = setup();

    expect(await projects.get(ELSEWISE)).toEqual({ id: ELSEWISE, name: 'elsewise', state: 'ok', absolutePath: '' });
  });

  test('returns null for unknown project', async () => {
    const { projects } = setup();

    expect(await projects.get({ daemon: 'local', project: 'gone' })).toBeNull();
  });
});

describe('add', () => {
  test('sends new source', async () => {
    const { projects, daemon } = setup();

    const project = await projects.add('local', { type: 'new', name: 'elsewise', absolutePath: '/code/elsewise' });

    expect(project.id).toEqual(ELSEWISE);
    expect(daemon.createProject).toHaveBeenCalledExactlyOnceWith({
      source: { case: 'new', value: { name: 'elsewise', absolutePath: '/code/elsewise' } },
    });
  });

  test('sends existing source', async () => {
    const { projects, daemon } = setup();

    await projects.add('local', { type: 'existing', absolutePath: '/code/elsewise' });

    expect(daemon.createProject).toHaveBeenCalledExactlyOnceWith({
      source: { case: 'existing', value: { name: undefined, absolutePath: '/code/elsewise' } },
    });
  });

  test('refreshes projects', async () => {
    const { projects, client } = setup();
    client.setQueryData(projectsQuery('local').queryKey, []);

    await projects.add('local', { type: 'new', name: 'elsewise' });

    expect(client.getQueryState(projectsQuery('local').queryKey)?.isInvalidated).toBe(true);
  });
});

describe('clone', () => {
  test('reports progress and returns project', async () => {
    const { projects, daemon } = setup();
    const onProgress = vi.fn();
    const signal = new AbortController().signal;

    const project = await projects.clone('local', { url: 'https://example.com/elsewise.git' }, { onProgress, signal });

    expect(project.id).toEqual(ELSEWISE);
    expect(onProgress).toHaveBeenCalledExactlyOnceWith({ phase: 'receiving', percent: 40 });
    expect(daemon.cloneProject).toHaveBeenCalledExactlyOnceWith(
      { url: 'https://example.com/elsewise.git', name: undefined, absolutePath: undefined },
      { signal },
    );
  });

  test('rejects stream without project', async () => {
    const { projects, daemon } = setup();
    daemon.cloneProject.mockImplementation(async function* () {});

    await expect(projects.clone('local', { url: 'https://example.com/elsewise.git' })).rejects.toThrow(
      'The clone ended without a project.',
    );
  });
});

describe('rename', () => {
  test('returns renamed project', async () => {
    const { projects, daemon } = setup();

    const project = await projects.rename(ELSEWISE, 'Elsewise');

    expect(project.name).toBe('Elsewise');
    expect(daemon.updateProject).toHaveBeenCalledExactlyOnceWith({ projectId: 'elsewise', name: 'Elsewise' });
  });

  test('shows name before daemon responds', async () => {
    const { projects, client, daemon } = setup();
    await projects.list('local');
    daemon.updateProject.mockReturnValue(new Promise(() => {}));

    void projects.rename(ELSEWISE, 'Elsewise');

    expect(client.getQueryData(projectsQuery('local').queryKey)?.[0]?.name).toBe('Elsewise');
  });

  test('restores name after failure', async () => {
    const { projects, client, daemon } = setup();
    await projects.list('local');
    daemon.updateProject.mockRejectedValue(new Error('Gone'));

    await expect(projects.rename(ELSEWISE, 'Elsewise')).rejects.toThrow('Gone');

    expect(client.getQueryData(projectsQuery('local').queryKey)?.[0]?.name).toBe('elsewise');
  });
});

describe('delete', () => {
  test('navigates away from shown project and removes its statuses', async () => {
    const { projects, router, daemon, show } = setup();
    await show(DHAKA);
    projects.workspaces.addStatus(DHAKA, 'running');

    await projects.delete(ELSEWISE, { deleteFiles: true });

    expect(router.state.location.pathname).toBe('/');
    expect(projects.workspaces.status(DHAKA)).toBe('idle');
    expect(daemon.deleteProjects).toHaveBeenCalledExactlyOnceWith({ projectIds: ['elsewise'], deleteFiles: true });
  });

  test('navigates away from loading project', async () => {
    const { projects, router } = setup();
    await router.navigate({
      to: '/$daemon/$project/$workspace',
      params: { daemon: 'local', project: 'notes', workspace: 'lisbon' },
    });
    await router.load();

    await projects.delete({ daemon: 'local', project: 'notes' });

    expect(router.state.location.pathname).toBe('/');
  });

  test('keeps other project shown', async () => {
    const { projects, router, show } = setup();
    await show(TOKYO);
    projects.workspaces.addStatus(TOKYO, 'running');

    await projects.delete(ELSEWISE);

    expect(router.state.location.pathname).toBe('/local/dotfiles/tokyo');
    expect(projects.workspaces.status(TOKYO)).toBe('running');
  });

  test('drops workspaces', async () => {
    const { projects, client } = setup();

    await projects.delete(ELSEWISE);

    expect(client.getQueryData(workspacesQuery('local', 'elsewise').queryKey)).toBeUndefined();
  });

  test('keeps project shown when daemon fails to delete it', async () => {
    const { projects, router, daemon, show } = setup();
    daemon.deleteProjects.mockResolvedValue({ failures: [{ message: 'Busy' }] });
    await show(DHAKA);
    projects.workspaces.addStatus(DHAKA, 'running');

    await expect(projects.delete(ELSEWISE)).rejects.toThrow('Busy');

    expect(router.state.location.pathname).toBe('/local/elsewise/dhaka');
    expect(projects.workspaces.status(DHAKA)).toBe('running');
  });
});

describe('searchRepositories', () => {
  const SIGNAL = { signal: new AbortController().signal };
  const DOTFILES = { name: 'matthias/dotfiles', url: 'https://github.com/matthias/dotfiles.git' };
  const NOTES = { name: 'matthias/notes', url: 'https://github.com/matthias/notes.git' };
  const TOOLS = { name: 'elsewise/tools', url: 'https://github.com/elsewise/tools.git' };

  test('merges groups by id with first defined values', async () => {
    const { projects } = setup();
    projects.addRepositorySources(APPLICATION_SCOPE, [
      async () => [{ id: 'github.matthias', label: 'GitHub · matthias', items: [DOTFILES] }],
      async () => [{ id: 'github.matthias', order: 10, label: 'GitHub', items: [NOTES] }],
    ]);

    expect(await projects.searchRepositories('', SIGNAL)).toEqual([
      { id: 'github.matthias', order: 10, label: 'GitHub · matthias', items: [DOTFILES, NOTES] },
    ]);
  });

  test('keeps first defined icon', async () => {
    const { projects } = setup();
    projects.addRepositorySources(APPLICATION_SCOPE, [
      async () => [{ id: 'github.matthias', items: [DOTFILES] }],
      async () => [{ id: 'github.matthias', icon: First, items: [NOTES] }],
      async () => [{ id: 'github.matthias', icon: Second, items: [] }],
    ]);

    expect((await projects.searchRepositories('', SIGNAL))[0]?.icon).toBe(First);
  });

  test('orders by order then id, unordered last', async () => {
    const { projects } = setup();
    projects.addRepositorySources(APPLICATION_SCOPE, [
      async () => [
        { id: 'c', items: [DOTFILES] },
        { id: 'b', order: 20, items: [DOTFILES] },
        { id: 'a', order: 20, items: [DOTFILES] },
        { id: 'd', order: 10, items: [DOTFILES] },
      ],
    ]);

    expect((await projects.searchRepositories('', SIGNAL)).map((group) => group.id)).toEqual(['d', 'a', 'b', 'c']);
  });

  test('hides empty groups', async () => {
    const { projects } = setup();
    projects.addRepositorySources(APPLICATION_SCOPE, [
      async () => [
        { id: 'github.matthias', items: [] },
        { id: 'github.elsewise', items: [TOOLS] },
      ],
    ]);

    expect((await projects.searchRepositories('', SIGNAL)).map((group) => group.id)).toEqual(['github.elsewise']);
  });

  test('skips rejecting source', async () => {
    const { projects } = setup();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    projects.addRepositorySources(APPLICATION_SCOPE, [
      async () => {
        throw new Error('Signed out');
      },
      async () => [{ id: 'github.elsewise', items: [TOOLS] }],
    ]);

    expect(await projects.searchRepositories('', SIGNAL)).toEqual([
      { id: 'github.elsewise', order: undefined, icon: undefined, label: undefined, items: [TOOLS] },
    ]);
  });

  test('passes query and signal', async () => {
    const { projects } = setup();
    const source = vi.fn(async () => []);
    projects.addRepositorySources(APPLICATION_SCOPE, [source]);

    await projects.searchRepositories('dot', SIGNAL);

    expect(source).toHaveBeenCalledExactlyOnceWith('dot', SIGNAL);
  });

  test('removes sources on dispose', async () => {
    const { projects } = setup();
    const scope = APPLICATION_SCOPE.child();
    projects.addRepositorySources(scope, [async () => [{ id: 'github.elsewise', items: [TOOLS] }]]);

    await scope.dispose();

    expect(await projects.searchRepositories('', SIGNAL)).toEqual([]);
  });
});

describe('addSources', () => {
  const { add } = DEFAULT_PROJECT_SOURCE_GROUPS;

  // Returns a source with `id` that adds no project.
  function source(id: string, order?: number, label = id): ProjectSource {
    return { id, order, label, add: async () => null };
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('starts with built-in sources', () => {
    const { projects } = setup();

    expect(projects.sourceGroups.map(({ id }) => id)).toEqual([add.id]);
    expect(projects.sources.map(({ id }) => id)).toEqual([add.sources.new.id, add.sources.import.id]);
  });

  test('adds groups until disposed, notifying', async () => {
    const { projects } = setup();
    const notify = vi.fn();
    projects.onChange(notify);
    const a = source('@test/a');
    const scope = APPLICATION_SCOPE.child();
    projects.addSources(scope, [{ id: 'test', sources: [a] }]);

    expect(projects.sourceGroups.at(-1)).toEqual({ id: 'test', sources: [a] });

    await scope.dispose();

    expect(projects.sourceGroups.map(({ id }) => id)).toEqual([add.id]);
    expect(notify).toHaveBeenCalledTimes(2);
  });

  test('merges groups by id', () => {
    const { projects } = setup();
    const template = source('@test/template', 30);
    projects.addSources(APPLICATION_SCOPE, [{ id: add.id, sources: [template] }]);

    expect(projects.sourceGroups).toHaveLength(1);
    expect(projects.sources.map(({ id }) => id)).toEqual([add.sources.new.id, add.sources.import.id, template.id]);
  });

  test('keeps first order, warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { projects } = setup();
    projects.addSources(APPLICATION_SCOPE, [{ id: add.id, order: 20, sources: [] }]);

    expect(projects.sourceGroups.map(({ order }) => order)).toEqual([add.order]);
    expect(warn).toHaveBeenCalledWith(`Project source group ${add.id} already has order 10, ignoring 20`);
  });

  test('keeps first submenu, warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { projects } = setup();
    projects.addSources(APPLICATION_SCOPE, [{ id: 'test', in: '@test/clone', sources: [] }]);
    projects.addSources(APPLICATION_SCOPE, [{ id: 'test', in: '@test/other', sources: [] }]);

    expect(projects.sourceGroups.at(-1)?.in).toBe('@test/clone');
    expect(warn).toHaveBeenCalledWith('Project source group test is already in @test/clone, ignoring @test/other');
  });

  test('keeps first of duplicate submenu in group', () => {
    const { projects } = setup();
    const first = { label: 'first', submenu: '@test/clone' };
    projects.addSources(APPLICATION_SCOPE, [{ id: 'test', sources: [first] }]);
    projects.addSources(APPLICATION_SCOPE, [{ id: 'test', sources: [{ label: 'second', submenu: '@test/clone' }] }]);

    expect(projects.sourceGroups.at(-1)?.sources).toEqual([first]);
  });

  test('sorts submenus among sources', () => {
    const { projects } = setup();
    const a = source('@test/a', 10);
    const c = source('@test/c', 30);
    const b = { order: 20, label: 'b', submenu: '@test/b' };
    projects.addSources(APPLICATION_SCOPE, [{ id: 'test', sources: [c, b, a] }]);

    expect(projects.sourceGroups.at(-1)?.sources).toEqual([a, b, c]);
    expect(projects.sources.slice(-2)).toEqual([a, c]);
  });

  test('sorts groups by order, then id', () => {
    const { projects } = setup();
    projects.addSources(APPLICATION_SCOPE, [
      { id: '@test/none', sources: [source('@test/d')] },
      { id: '@test/b', order: 20, sources: [source('@test/c')] },
      { id: '@test/a', order: 20, sources: [source('@test/b')] },
      { id: '@test/first', order: 5, sources: [source('@test/a')] },
    ]);

    expect(projects.sourceGroups.map(({ id }) => id)).toEqual([
      '@test/first',
      add.id,
      '@test/a',
      '@test/b',
      '@test/none',
    ]);
  });

  test('sorts sources by order, then label', () => {
    const { projects } = setup();
    projects.addSources(APPLICATION_SCOPE, [
      {
        id: 'test',
        sources: [
          source('@test/none', undefined, 'None'),
          source('@test/c', 10, 'C'),
          source('@test/b', 10, 'B'),
          source('@test/a', 5, 'A'),
        ],
      },
    ]);

    expect(projects.sources.slice(-4).map(({ id }) => id)).toEqual(['@test/a', '@test/b', '@test/c', '@test/none']);
  });

  test('keeps first of duplicate id across groups, warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { projects } = setup();
    const first = source('@test/a', undefined, 'first');
    projects.addSources(APPLICATION_SCOPE, [{ id: 'test', sources: [first] }]);
    projects.addSources(APPLICATION_SCOPE, [{ id: 'other', sources: [source('@test/a', undefined, 'second')] }]);

    expect(projects.sources.filter(({ id }) => id === '@test/a')).toEqual([first]);
    expect(warn).toHaveBeenCalledWith('Project source @test/a was already added');
  });

  test('restores duplicate once first is disposed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { projects } = setup();
    const scope = APPLICATION_SCOPE.child();
    projects.addSources(scope, [{ id: 'test', sources: [source('@test/a', undefined, 'first')] }]);
    const second = source('@test/a', undefined, 'second');
    projects.addSources(APPLICATION_SCOPE, [{ id: 'other', sources: [second] }]);

    await scope.dispose();

    expect(projects.sources.filter(({ id }) => id === '@test/a')).toEqual([second]);
  });
});
