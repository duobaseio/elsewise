import {
  type Application,
  DEFAULT_DIFF_SOURCE_GROUPS,
  type DiffContent,
  type DiffSourceGroup,
  type WorkspaceId,
} from '@elsewise/frontend-plugin';
import { Code, TransportError } from '@elsewise/transport';
import type { QueryClient } from '@tanstack/react-query';
import { daemonQuery } from '@/daemon';
import type { ReadFileAtRevisionResponse } from '@/gen/elsewise/daemon/git/v1/git_service_pb';

/**
 * Returns the built-in git group, whose sources read a file as staged or at `HEAD` from its workspace's daemon.
 */
// TODO: Add the branch source once the daemon returns the repository's default branch.
// TODO: Declare as a constant once the application exposes the daemon.
export function gitDiffSourceGroup(client: QueryClient): DiffSourceGroup {
  const { sources, ...group } = DEFAULT_DIFF_SOURCE_GROUPS.git;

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

  return {
    ...group,
    sources: [
      {
        ...sources.unstaged,
        label: 'Unstaged',
        revision: (application, workspace, relativePath) => read(application, workspace, relativePath, '', 'Staged'),
      },
      {
        ...sources.uncommitted,
        label: 'Uncommitted',
        revision: (application, workspace, relativePath) => read(application, workspace, relativePath, 'HEAD', 'HEAD'),
      },
    ],
  };
}
