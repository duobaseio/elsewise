import { create } from '@bufbuild/protobuf';
import { type Application, DEFAULT_DIFF_SOURCE_GROUPS, type Workspace } from '@elsewise/frontend-plugin';
import { Code, TransportError } from '@elsewise/transport';
import { QueryClient } from '@tanstack/react-query';
import { describe, expect, test, vi } from 'vitest';
import { type Daemon, daemonQuery } from '@/daemon';
import { ReadFileAtRevisionResponseSchema } from '@/gen/elsewise/daemon/git/v1/git_service_pb';
import { gitDiffSourceGroup } from './diff-sources';

const SINGAPORE = { daemon: 'local', project: 'elsewise', workspace: 'singapore' };
const WORKSPACE: Workspace = { id: SINGAPORE, name: 'singapore', state: 'ok', main: true, absolutePath: '/repo' };
const { unstaged, uncommitted } = DEFAULT_DIFF_SOURCE_GROUPS.git.sources;

// Returns the base of the source with `id` for `a.ts`, read from a daemon whose git reads with `readFileAtRevision`.
function base(
  id: string,
  readFileAtRevision: Daemon['git']['readFileAtRevision'],
  workspace: Workspace | null = WORKSPACE,
) {
  const client = new QueryClient();
  client.setQueryData(daemonQuery('local').queryKey, { git: { readFileAtRevision } } as unknown as Daemon);
  const application = { projects: { workspaces: { get: async () => workspace } } } as unknown as Application;
  const group = gitDiffSourceGroup(client);
  const source = group.sources.find((other) => other.id === id);
  if (source === undefined) {
    throw new Error(`No source ${id}`);
  }
  return source.revision(application, SINGAPORE, 'a.ts');
}

function text(content: string, binary = false) {
  return create(ReadFileAtRevisionResponseSchema, { binary, content: new TextEncoder().encode(content) });
}

describe('gitDiffSourceGroup', () => {
  test('reads unstaged base as staged', async () => {
    const read = vi.fn(async () => text('staged\n'));

    await expect(base(unstaged.id, read)).resolves.toEqual({
      label: 'Staged',
      content: { type: 'text', content: 'staged\n' },
    });
    expect(read).toHaveBeenCalledWith({ absolutePath: '/repo', relativePath: 'a.ts', revision: '' });
  });

  test('reads uncommitted base at HEAD', async () => {
    const read = vi.fn(async () => text('head\n'));

    await expect(base(uncommitted.id, read)).resolves.toEqual({
      label: 'HEAD',
      content: { type: 'text', content: 'head\n' },
    });
    expect(read).toHaveBeenCalledWith({ absolutePath: '/repo', relativePath: 'a.ts', revision: 'HEAD' });
  });

  test('returns null content for file missing at revision', async () => {
    const read = async () => {
      throw new TransportError(Code.NOT_FOUND, 'missing');
    };

    await expect(base(uncommitted.id, read)).resolves.toEqual({ label: 'HEAD', content: null });
  });

  test('rejects other failures', async () => {
    const read = async () => {
      throw new TransportError(Code.FAILED_PRECONDITION, 'not a git repository');
    };

    await expect(base(uncommitted.id, read)).rejects.toThrow('not a git repository');
  });

  test('returns binary file as bytes', async () => {
    await expect(base(uncommitted.id, async () => text('a\0b', true))).resolves.toEqual({
      label: 'HEAD',
      content: { type: 'binary', content: new TextEncoder().encode('a\0b') },
    });
  });

  test('rejects missing workspace', async () => {
    await expect(base(uncommitted.id, async () => text(''), null)).rejects.toThrow('The workspace no longer exists.');
  });
});
