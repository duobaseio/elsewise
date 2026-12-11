import { create } from '@bufbuild/protobuf';
import { type Application, DEFAULT_DIFF_SOURCES, type Workspace } from '@elsewise/frontend-plugin';
import { Code, TransportError } from '@elsewise/transport';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, test, vi } from 'vitest';
import type { DaemonManager } from '@/daemon/daemon-manager';
import { DaemonsManager, daemonQuery } from '@/daemon/daemons-manager';
import {
  GetMergeBaseResponseSchema,
  ReadFileAtRevisionResponseSchema,
} from '@/gen/elsewise/daemon/git/v1/git_service_pb';
import { gitDiffSources } from './diff-sources';

const SINGAPORE = { daemon: 'local', project: 'elsewise', workspace: 'singapore' };
const WORKSPACE: Workspace = { id: SINGAPORE, name: 'singapore', state: 'ok', main: true, absolutePath: '/repo' };
const { unstaged, uncommitted, branch } = DEFAULT_DIFF_SOURCES;

// Returns the base of the source with `id` for `a.ts`, read from a daemon whose git reads with `readFileAtRevision` and
// finds merge bases with `getMergeBase`.
function base(
  id: string,
  readFileAtRevision: DaemonManager['git']['readFileAtRevision'],
  workspace: Workspace | null = WORKSPACE,
  getMergeBase?: DaemonManager['git']['getMergeBase'],
) {
  const client = new QueryClient();
  const daemons = new DaemonsManager(client);
  client.setQueryData(daemonQuery('local').queryKey, {
    git: { readFileAtRevision, getMergeBase },
  } as unknown as DaemonManager);
  const application = { projects: { workspaces: { get: async () => workspace } } } as unknown as Application;
  const source = gitDiffSources(daemons).find((other) => other.id === id);
  if (source === undefined) {
    throw new Error(`No source ${id}`);
  }
  return source.revision(application, SINGAPORE, 'a.ts');
}

function text(content: string, binary = false) {
  return create(ReadFileAtRevisionResponseSchema, { binary, content: new TextEncoder().encode(content) });
}

describe('gitDiffSources', () => {
  test('reads unstaged base as staged', async () => {
    const read = vi.fn(async () => text('staged\n'));

    await expect(base(unstaged, read)).resolves.toEqual({
      label: 'Staged',
      content: { type: 'text', content: 'staged\n' },
    });
    expect(read).toHaveBeenCalledWith({ absolutePath: '/repo', relativePath: 'a.ts', revision: '' });
  });

  test('reads uncommitted base at HEAD', async () => {
    const read = vi.fn(async () => text('head\n'));

    await expect(base(uncommitted, read)).resolves.toEqual({
      label: 'HEAD',
      content: { type: 'text', content: 'head\n' },
    });
    expect(read).toHaveBeenCalledWith({ absolutePath: '/repo', relativePath: 'a.ts', revision: 'HEAD' });
  });

  test('returns null content for file missing at revision', async () => {
    const read = async () => {
      throw new TransportError(Code.NOT_FOUND, 'missing');
    };

    await expect(base(uncommitted, read)).resolves.toEqual({ label: 'HEAD', content: null });
  });

  test('rejects other failures', async () => {
    const read = async () => {
      throw new TransportError(Code.FAILED_PRECONDITION, 'not a git repository');
    };

    await expect(base(uncommitted, read)).rejects.toThrow('not a git repository');
  });

  test('returns binary file as bytes', async () => {
    await expect(base(uncommitted, async () => text('a\0b', true))).resolves.toEqual({
      label: 'HEAD',
      content: { type: 'binary', content: new TextEncoder().encode('a\0b') },
    });
  });

  test('reads branch base at merge base with default branch', async () => {
    const read = vi.fn(async () => text('forked\n'));
    const merge = vi.fn(async () => create(GetMergeBaseResponseSchema, { hash: 'a1b2c3d4e5f6' }));

    await expect(base(branch, read, WORKSPACE, merge)).resolves.toEqual({
      label: 'Branch (a1b2c3d)',
      content: { type: 'text', content: 'forked\n' },
    });
    expect(merge).toHaveBeenCalledWith({ absolutePath: '/repo', revision: 'origin/HEAD' });
    expect(read).toHaveBeenCalledWith({ absolutePath: '/repo', relativePath: 'a.ts', revision: 'a1b2c3d4e5f6' });
  });

  test('rejects branch without shared history', async () => {
    const merge = async () => create(GetMergeBaseResponseSchema, { hash: '' });

    await expect(base(branch, async () => text(''), WORKSPACE, merge)).rejects.toThrow(
      'The branch shares no history with the default branch.',
    );
  });

  test('rejects branch when merge base fails', async () => {
    const merge = async () => {
      throw new TransportError(Code.FAILED_PRECONDITION, 'origin/HEAD is not a revision');
    };

    await expect(base(branch, async () => text(''), WORKSPACE, merge)).rejects.toThrow('origin/HEAD is not a revision');
  });

  test('rejects missing workspace', async () => {
    await expect(base(uncommitted, async () => text(''), null)).rejects.toThrow('The workspace no longer exists.');
  });
});
