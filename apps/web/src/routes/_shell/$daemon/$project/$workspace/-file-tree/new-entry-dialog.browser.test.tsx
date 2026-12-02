import { create } from '@bufbuild/protobuf';
import type { Workspace } from '@elsewise/frontend-plugin';
import { Code, TransportError } from '@elsewise/transport';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-context';
import type { ApplicationManager } from '@/application-manager';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import {
  CreateDirectoryResponseSchema,
  WriteFileResponseSchema,
} from '@/gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import { builtInApplication } from '../../../../../../../test/commands';
import { stubComponents } from '../../../../../../../test/dock-stubs';
import { usePanelFocus } from '../-dock/panel';
import { WorkspaceDock } from '../route';
import { NewEntryDialog } from './new-entry-dialog';

const WORKSPACE: Workspace = {
  id: { daemon: LOCAL_DAEMON_ID, project: 'elsewise', workspace: 'singapore' },
  name: 'Singapore',
  state: 'ok',
  main: false,
  absolutePath: '/elsewise',
};

// Renders the dialog over a daemon whose writeFile and createDirectory are given, and returns the application to open
// it with.
async function mount({
  writeFile = async () => create(WriteFileResponseSchema),
  createDirectory = async () => create(CreateDirectoryResponseSchema),
}: {
  writeFile?: DaemonManager['fileSystem']['writeFile'];
  createDirectory?: DaemonManager['fileSystem']['createDirectory'];
} = {}): Promise<ApplicationManager> {
  const client = new QueryClient();
  const daemons = new DaemonsManager(client);
  client.setQueryData(daemonQuery(LOCAL_DAEMON_ID).queryKey, {
    fileSystem: { writeFile, createDirectory },
  } as unknown as DaemonManager);
  const application = builtInApplication({ daemons });
  await render(
    <QueryClientProvider client={client}>
      <ApplicationManagerContext value={application}>
        <NewEntryDialog />
      </ApplicationManagerContext>
    </QueryClientProvider>,
  );
  return application;
}

// An editor that has nothing to focus until it has loaded.
function Editor() {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const timeout = setTimeout(() => setLoaded(true), 30);
    return () => clearTimeout(timeout);
  }, []);
  usePanelFocus(loaded ? (content) => content.querySelector('textarea')?.focus() : null);
  return loaded ? <textarea aria-label="Editor" /> : null;
}

// Renders the dialog beside the workspace's active dock, whose file tree has the focus.
async function mountWithDock(): Promise<ApplicationManager> {
  const client = new QueryClient();
  const daemons = new DaemonsManager(client);
  client.setQueryData(daemonQuery(LOCAL_DAEMON_ID).queryKey, {
    fileSystem: {
      writeFile: async () => create(WriteFileResponseSchema),
      createDirectory: async () => create(CreateDirectoryResponseSchema),
    },
  } as unknown as DaemonManager);
  const application = builtInApplication({
    daemons,
    panelComponents: stubComponents({
      file: { panel: Editor },
      fileTree: { panel: () => <button type="button">Tree</button> },
    }),
  });
  await render(
    <QueryClientProvider client={client}>
      <ApplicationManagerContext value={application}>
        <div style={{ width: 1100, height: 700 }}>
          <WorkspaceDock
            onDockviewReady={(dockview) => {
              application.docks.active = application.docks.attach(WORKSPACE.id, dockview);
            }}
          />
        </div>
        <NewEntryDialog />
      </ApplicationManagerContext>
    </QueryClientProvider>,
  );
  await userEvent.click(page.getByRole('button', { name: 'Tree' }));
  return application;
}

function open(application: ApplicationManager, folder: string, kind: 'file' | 'folder') {
  application.fileTree.newDialog.openWithPayload({ workspace: WORKSPACE, folder, kind });
}

describe('NewEntryDialog', () => {
  test('creates file', async () => {
    const writeFile = vi.fn<DaemonManager['fileSystem']['writeFile']>(async () => create(WriteFileResponseSchema));
    const application = await mount({ writeFile });
    open(application, 'src/', 'file');

    await expect.element(page.getByRole('heading', { name: 'New file in “src”' })).toBeVisible();
    await userEvent.fill(page.getByLabelText('Name'), 'notes.md');
    await userEvent.click(page.getByRole('button', { name: 'Create' }));

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(writeFile.mock.calls).toEqual([[{ root: '/elsewise', relativePath: 'src/notes.md' }]]);
  });

  test('opens created file and focuses its editor', async () => {
    const application = await mountWithDock();
    open(application, 'src/', 'file');

    await userEvent.fill(page.getByLabelText('Name'), 'notes.md');
    await userEvent.click(page.getByRole('button', { name: 'Create' }));

    await expect
      .poll(() => application.docks.active?.activePanel)
      .toMatchObject({ type: 'file', relativePath: 'src/notes.md' });
    await expect.element(page.getByLabelText('Editor')).toHaveFocus();
  });

  test('returns focus to file tree for created folder', async () => {
    const application = await mountWithDock();
    open(application, 'src/', 'folder');

    await userEvent.fill(page.getByLabelText('Name'), 'docs');
    await userEvent.click(page.getByRole('button', { name: 'Create' }));

    await expect.element(page.getByRole('button', { name: 'Tree' })).toHaveFocus();
    expect(application.docks.active?.panels.filter((panel) => panel.type === 'file')).toEqual([]);
  });

  test('creates folder in root on enter', async () => {
    const createDirectory = vi.fn<DaemonManager['fileSystem']['createDirectory']>(async () =>
      create(CreateDirectoryResponseSchema),
    );
    const application = await mount({ createDirectory });
    open(application, '', 'folder');

    await expect.element(page.getByRole('heading', { name: 'New folder in “Singapore”' })).toBeVisible();
    await userEvent.fill(page.getByLabelText('Name'), 'docs');
    await userEvent.keyboard('{Enter}');

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(createDirectory.mock.calls).toEqual([[{ root: '/elsewise', relativePath: 'docs' }]]);
  });

  test('creates nested path', async () => {
    const writeFile = vi.fn<DaemonManager['fileSystem']['writeFile']>(async () => create(WriteFileResponseSchema));
    const application = await mount({ writeFile });
    open(application, 'src/', 'file');

    await userEvent.fill(page.getByLabelText('Name'), '/lib//util/index.ts');
    await userEvent.click(page.getByRole('button', { name: 'Create' }));

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(writeFile.mock.calls).toEqual([[{ root: '/elsewise', relativePath: 'src/lib/util/index.ts' }]]);
  });

  test('refuses backslash', async () => {
    const writeFile = vi.fn<DaemonManager['fileSystem']['writeFile']>(async () => create(WriteFileResponseSchema));
    const application = await mount({ writeFile });
    open(application, 'src/', 'file');

    await userEvent.fill(page.getByLabelText('Name'), 'lib\\index.ts');
    await userEvent.click(page.getByRole('button', { name: 'Create' }));

    await expect.element(page.getByRole('alert')).toHaveTextContent('Names cannot contain “\\”.');
    expect(writeFile).not.toHaveBeenCalled();
  });

  test('disables create without name', async () => {
    const application = await mount();
    open(application, 'src/', 'file');

    await userEvent.fill(page.getByLabelText('Name'), '  ');

    await expect.element(page.getByRole('button', { name: 'Create' })).toBeDisabled();
  });

  test('reports existing entry', async () => {
    const application = await mount({
      writeFile: async () => {
        throw new TransportError(Code.ALREADY_EXISTS, 'an entry is already at the path');
      },
    });
    open(application, 'src/', 'file');

    await userEvent.fill(page.getByLabelText('Name'), 'notes.md');
    await userEvent.click(page.getByRole('button', { name: 'Create' }));

    await expect.element(page.getByRole('alert')).toHaveTextContent('“notes.md” already exists in “src”.');
    await expect.element(page.getByRole('dialog')).toBeVisible();
  });

  test('reports failure', async () => {
    const application = await mount({
      createDirectory: async () => {
        throw new TransportError(Code.PERMISSION_DENIED, 'denied');
      },
    });
    open(application, 'src/', 'folder');

    await userEvent.fill(page.getByLabelText('Name'), 'docs');
    await userEvent.click(page.getByRole('button', { name: 'Create' }));

    await expect.element(page.getByRole('alert')).toHaveTextContent('Could not create “docs”denied');
  });

  test('resets form for each opening', async () => {
    const application = await mount();
    open(application, 'src/', 'file');
    await userEvent.fill(page.getByLabelText('Name'), 'notes.md');
    await userEvent.keyboard('{Escape}');
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();

    open(application, 'lib/', 'folder');

    await expect.element(page.getByRole('heading', { name: 'New folder in “lib”' })).toBeVisible();
    await expect.element(page.getByLabelText('Name')).toHaveValue('');
  });

  test('cancels', async () => {
    const writeFile = vi.fn<DaemonManager['fileSystem']['writeFile']>(async () => create(WriteFileResponseSchema));
    const application = await mount({ writeFile });
    open(application, 'src/', 'file');

    await userEvent.fill(page.getByLabelText('Name'), 'notes.md');
    await userEvent.click(page.getByRole('button', { name: 'Cancel' }));

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(writeFile).not.toHaveBeenCalled();
  });

  test('switches to file for file name', async () => {
    const writeFile = vi.fn<DaemonManager['fileSystem']['writeFile']>(async () => create(WriteFileResponseSchema));
    const createDirectory = vi.fn<DaemonManager['fileSystem']['createDirectory']>(async () =>
      create(CreateDirectoryResponseSchema),
    );
    const application = await mount({ writeFile, createDirectory });
    open(application, 'src/', 'folder');

    await userEvent.fill(page.getByLabelText('Name'), 'notes.md');
    await expect.element(page.getByText(/Did you mean to/)).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'create a file' }));

    await expect.element(page.getByRole('heading', { name: 'New file in “src”' })).toBeVisible();
    await expect.element(page.getByLabelText('Name')).toHaveValue('notes.md');
    await userEvent.click(page.getByRole('button', { name: 'Create' }));
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(writeFile.mock.calls).toEqual([[{ root: '/elsewise', relativePath: 'src/notes.md' }]]);
    expect(createDirectory).not.toHaveBeenCalled();
  });

  test('creates folder for file name on enter', async () => {
    const createDirectory = vi.fn<DaemonManager['fileSystem']['createDirectory']>(async () =>
      create(CreateDirectoryResponseSchema),
    );
    const application = await mount({ createDirectory });
    open(application, 'src/', 'folder');

    await userEvent.fill(page.getByLabelText('Name'), 'notes.md');
    await userEvent.keyboard('{Enter}');

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(createDirectory.mock.calls).toEqual([[{ root: '/elsewise', relativePath: 'src/notes.md' }]]);
  });

  test('omits hint for folder names', async () => {
    const application = await mount();
    open(application, 'src/', 'folder');

    for (const name of ['.github', 'v1.2', 'docs', 'notes.md/']) {
      await userEvent.fill(page.getByLabelText('Name'), name);
      await expect.element(page.getByLabelText('Name')).toHaveValue(name);
      expect(page.getByText(/Did you mean to/).query()).toBeNull();
    }
  });

  test('omits hint for new file', async () => {
    const application = await mount();
    open(application, 'src/', 'file');

    await userEvent.fill(page.getByLabelText('Name'), 'notes.md');
    await expect.element(page.getByLabelText('Name')).toHaveValue('notes.md');

    expect(page.getByText(/Did you mean to/).query()).toBeNull();
  });
});
