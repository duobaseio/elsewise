import { create } from '@bufbuild/protobuf';
import { DEFAULT_FILE_ICONS, FileIconProvider, type FileIcons } from '@elsewise/components/components/file-icon';
import { toast } from '@elsewise/components/components/toast';
import type { Workspace } from '@elsewise/frontend-plugin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, test, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ApplicationManagerContext } from '@/application-context';
import type { ApplicationManager } from '@/application-manager';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery, LOCAL_DAEMON_ID } from '@/daemon/daemons-manager';
import type { PasteEntry } from '@/fs/paste';
import {
  CopyEntriesResponseSchema,
  CopyEntriesResponse_Failure_Reason as CopyReason,
} from '@/gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import {
  MoveResponse_Failure_Reason as MoveReason,
  MoveResponseSchema,
} from '@/gen/elsewise/daemon/git/v1/git_service_pb';
import { builtInApplication } from '../../../../../../../test/commands';
import { OverwriteEntriesDialog } from './overwrite-entries-dialog';

const WORKSPACE: Workspace = {
  id: { daemon: LOCAL_DAEMON_ID, project: 'elsewise', workspace: 'singapore' },
  name: 'Singapore',
  state: 'ok',
  main: false,
  absolutePath: '/elsewise',
};

const ENTRIES: readonly PasteEntry[] = [
  { source: 'a.ts', destination: 'src/a.ts', folder: false },
  { source: 'b.ts', destination: 'src/b.ts', folder: false },
  { source: 'docs', destination: 'src/docs', folder: true },
];

// Renders the dialog with `icons`, over a daemon whose copyEntries and move are given, and returns the application to
// open it with.
async function mount({
  copyEntries = async () => create(CopyEntriesResponseSchema),
  move = async () => create(MoveResponseSchema),
  icons = DEFAULT_FILE_ICONS,
}: {
  copyEntries?: DaemonManager['fileSystem']['copyEntries'];
  move?: DaemonManager['git']['move'];
  icons?: FileIcons;
} = {}): Promise<ApplicationManager> {
  const client = new QueryClient();
  const daemons = new DaemonsManager(client);
  client.setQueryData(daemonQuery(LOCAL_DAEMON_ID).queryKey, {
    fileSystem: { copyEntries },
    git: { move },
  } as unknown as DaemonManager);
  const application = builtInApplication({ daemons });
  await render(
    <QueryClientProvider client={client}>
      <ApplicationManagerContext value={application}>
        <FileIconProvider icons={icons}>
          <OverwriteEntriesDialog />
        </FileIconProvider>
      </ApplicationManagerContext>
    </QueryClientProvider>,
  );
  return application;
}

function open(application: ApplicationManager, cut: boolean, entries: readonly PasteEntry[]) {
  application.fileTree.clipboard.set({ cut, workspace: WORKSPACE.id, paths: entries.map((entry) => entry.source) });
  application.fileTree.overwriteDialog.openWithPayload({ workspace: WORKSPACE, folder: 'src', cut, entries });
}

describe('OverwriteEntriesDialog', () => {
  test('overwrites single entry', async () => {
    const copyEntries = vi.fn<DaemonManager['fileSystem']['copyEntries']>(async () =>
      create(CopyEntriesResponseSchema),
    );
    const application = await mount({ copyEntries });
    open(application, false, ENTRIES.slice(0, 1));

    await expect.element(page.getByRole('heading', { name: 'Overwrite “a.ts” file?' })).toBeVisible();
    await expect.element(page.getByText('“a.ts” already exists in “src”.')).toBeVisible();
    await expect.element(page.getByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(page.getByRole('button', { name: 'Overwrite' }));

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(copyEntries.mock.calls).toEqual([
      [
        {
          root: '/elsewise',
          entries: [{ relativePath: 'a.ts', newRelativePath: 'src/a.ts' }],
          overwrite: true,
        },
      ],
    ]);
  });

  test('warns single folder loses contents', async () => {
    const application = await mount();
    open(application, false, ENTRIES.slice(2));

    await expect.element(page.getByRole('heading', { name: 'Overwrite “docs” folder?' })).toBeVisible();
    await expect
      .element(
        page.getByText(
          '“docs” already exists in “src”. The existing folder’s files and subfolders will be permanently deleted.',
        ),
      )
      .toBeVisible();
  });

  test('warns folders lose contents', async () => {
    const application = await mount();
    open(application, false, [ENTRIES[2] as PasteEntry, { source: 'lib', destination: 'src/lib', folder: true }]);

    await expect
      .element(
        page.getByText(
          'These folders already exist in “src”. Overwritten folders’ files and subfolders will be permanently deleted.',
        ),
      )
      .toBeVisible();
  });

  test('omits warning for files', async () => {
    const application = await mount();
    open(application, false, ENTRIES.slice(0, 2));

    await expect.element(page.getByText('These files already exist in “src”.', { exact: true })).toBeVisible();
  });

  test('draws folder with file icons', async () => {
    const folder = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E';
    const application = await mount({ icons: { ...DEFAULT_FILE_ICONS, folder: { kind: 'image', src: folder } } });
    open(application, false, ENTRIES);

    await expect.element(page.getByRole('dialog')).toBeVisible();
    expect(
      [...page.getByRole('dialog').element().querySelectorAll('img')].map((image) => image.getAttribute('src')),
    ).toEqual([folder]);
  });

  test('overwrites checked entries', async () => {
    const move = vi.fn<DaemonManager['git']['move']>(async () => create(MoveResponseSchema));
    const application = await mount({ move });
    open(application, true, ENTRIES);

    await expect.element(page.getByRole('heading', { name: 'Overwrite 3 files and folders?' })).toBeVisible();
    await expect
      .element(
        page.getByText(
          'These files and folders already exist in “src”. Overwritten folders’ files and subfolders will be permanently deleted.',
        ),
      )
      .toBeVisible();
    await userEvent.click(page.getByRole('checkbox', { name: 'b.ts' }));
    await userEvent.click(page.getByRole('button', { name: 'Overwrite' }));

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(move.mock.calls).toEqual([
      [
        {
          absolutePath: '/elsewise',
          entries: [
            { relativePath: 'a.ts', newRelativePath: 'src/a.ts' },
            { relativePath: 'docs', newRelativePath: 'src/docs' },
          ],
          overwrite: true,
        },
      ],
    ]);
  });

  test('fits few entries without scrolling', async () => {
    const application = await mount();
    open(application, false, ENTRIES.slice(0, 2));
    await expect.element(page.getByRole('checkbox', { name: 'a.ts' })).toBeVisible();

    const list = page.getByRole('checkbox', { name: 'a.ts' }).element().closest('label')?.parentElement;

    expect([list?.scrollWidth, list?.scrollHeight]).toEqual([list?.clientWidth, list?.clientHeight]);
  });

  test('disables overwrite with nothing checked', async () => {
    const application = await mount();
    open(application, false, ENTRIES.slice(0, 2));

    await userEvent.click(page.getByRole('checkbox', { name: 'a.ts' }));
    await userEvent.click(page.getByRole('checkbox', { name: 'b.ts' }));

    await expect.element(page.getByRole('button', { name: 'Overwrite' })).toBeDisabled();
  });

  test('skips every entry', async () => {
    const move = vi.fn<DaemonManager['git']['move']>(async () => create(MoveResponseSchema));
    const application = await mount({ move });
    open(application, true, ENTRIES);

    await userEvent.click(page.getByRole('button', { name: 'Skip' }));

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(move).not.toHaveBeenCalled();
  });

  test('leaves clipboard alone', async () => {
    const application = await mount();
    open(application, true, ENTRIES);
    const skipped = application.fileTree.clipboard.peek();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(application.fileTree.clipboard.peek()).toBe(skipped);

    open(application, true, ENTRIES);
    const escaped = application.fileTree.clipboard.peek();
    await expect.element(page.getByRole('dialog')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();

    expect(application.fileTree.clipboard.peek()).toBe(escaped);
  });

  test('moves clipboard paths of overwritten entries', async () => {
    const application = await mount({
      move: async () =>
        create(MoveResponseSchema, {
          failures: [{ relativePath: 'b.ts', reason: MoveReason.OTHER, message: 'denied' }],
        }),
    });
    application.fileTree.overwriteDialog.openWithPayload({
      workspace: WORKSPACE,
      folder: 'src',
      cut: true,
      entries: ENTRIES,
    });
    application.fileTree.clipboard.set({
      cut: false,
      workspace: WORKSPACE.id,
      paths: ['a.ts', 'b.ts', 'docs/', 'other.ts'],
    });

    await userEvent.click(page.getByRole('button', { name: 'Overwrite' }));

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(application.fileTree.clipboard.peek()?.paths).toEqual(['src/a.ts', 'b.ts', 'src/docs/', 'other.ts']);
  });

  test('moves open files of overwritten entries', async () => {
    const application = await mount({
      move: async () =>
        create(MoveResponseSchema, {
          failures: [{ relativePath: 'b.ts', reason: MoveReason.OTHER, message: 'denied' }],
        }),
    });
    const moved = vi.spyOn(application.docks, 'moveFiles');
    application.fileTree.overwriteDialog.openWithPayload({
      workspace: WORKSPACE,
      folder: 'src',
      cut: true,
      entries: ENTRIES,
    });

    await userEvent.click(page.getByRole('button', { name: 'Overwrite' }));

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(moved.mock.calls).toEqual([
      [WORKSPACE.id, 'a.ts', 'src/a.ts'],
      [WORKSPACE.id, 'docs/', 'src/docs/'],
    ]);
  });

  test('reports failed entry', async () => {
    const add = vi.spyOn(toast, 'add');
    const application = await mount({
      copyEntries: async () =>
        create(CopyEntriesResponseSchema, {
          failures: [{ relativePath: 'a.ts', reason: CopyReason.OTHER, message: 'denied' }],
        }),
    });
    open(application, false, ENTRIES.slice(0, 2));

    await userEvent.click(page.getByRole('button', { name: 'Overwrite' }));

    await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
    expect(add).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ type: 'error', title: 'Copying “a.ts” failed', description: 'denied' }),
    );
  });
});
