import {
  type Application,
  DEFAULT_DIFF_SOURCES,
  type DiffContent,
  type DiffSource,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import { Code, TransportError } from '@elsewise/transport';
import type { QueryClient } from '@tanstack/react-query';
import { daemonQuery } from '@/daemon';
import type { ReadFileAtRevisionResponse } from '@/gen/elsewise/daemon/git/v1/git_service_pb';

/**
 * Returns the built-in git sources, which read a file as staged, at `HEAD` or where its branch left the default branch,
 * from its workspace's daemon.
 */
// TODO: Declare as a constant once the application exposes the daemon.
export function gitDiffSources(client: QueryClient): DiffSource[] {
  // Returns the file at `revision`, as staged if empty, with null content if it does not exist there.
  const read = async (
    application: Application,
    workspace: WorkspaceId,
    relativePath: string,
    revision: string,
    label: string,
  ): Promise<DiffContent> => {
    const found = await application.projects.workspaces.get(workspace);
    if (found === null) {
      throw new Error('The workspace no longer exists.');
    }

    const { git } = await client.query(daemonQuery(workspace.daemon));
    let file: ReadFileAtRevisionResponse;
    try {
      file = await git.readFileAtRevision({ absolutePath: found.absolutePath, relativePath, revision });
    } catch (error) {
      if (error instanceof TransportError && error.code === Code.NOT_FOUND) {
        return { label, content: null };
      }
      throw error;
    }

    return {
      label,
      content: file.binary
        ? { type: 'binary', content: file.content }
        : { type: 'text', content: new TextDecoder().decode(file.content) },
    };
  };

  return [
    {
      id: DEFAULT_DIFF_SOURCES.unstaged,
      label: 'Unstaged',
      revision: (application, workspace, relativePath) => read(application, workspace, relativePath, '', 'Staged'),
    },
    {
      id: DEFAULT_DIFF_SOURCES.uncommitted,
      label: 'Uncommitted',
      revision: (application, workspace, relativePath) => read(application, workspace, relativePath, 'HEAD', 'HEAD'),
    },
    {
      id: DEFAULT_DIFF_SOURCES.branch,
      label: 'Branch',
      revision: async (application, workspace, relativePath) => {
        const found = await application.projects.workspaces.get(workspace);
        if (found === null) {
          throw new Error('The workspace no longer exists.');
        }

        const { git } = await client.query(daemonQuery(workspace.daemon));
        // TODO: Use the workspace's compare branch once it has one.
        const { hash } = await git.getMergeBase({ absolutePath: found.absolutePath, revision: 'origin/HEAD' });
        if (hash === '') {
          throw new Error('The branch shares no history with the default branch.');
        }

        return read(application, workspace, relativePath, hash, `Branch (${hash.slice(0, 7)})`);
      },
    },
  ];
}
