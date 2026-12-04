import path from 'node:path';
import type { DaemonSettings } from '@elsewise/daemon-plugin';
import { GitService } from '../../src/gen/elsewise/daemon/git/v1/git_service_pb';
import { Git } from '../../src/git/git';
import { Harness } from '../harness';
import { isolateGit, Repo } from './repo';

/**
 * A harness that starts the git service with a client.
 */
export class GitHarness extends Harness<typeof GitService> {
  /**
   * Starts a daemon with the git settings and returns the harness.
   */
  static async start(settings?: Partial<DaemonSettings['git']>): Promise<GitHarness> {
    const harness = await GitHarness.connect(GitService, { settings: { git: settings } });
    await isolateGit(harness.nativeRoot);
    return harness;
  }

  /**
   * Creates and initializes a repository under the root.
   */
  async repo(name: string): Promise<Repo> {
    const repo = new Repo(path.join(this.nativeRoot, name));
    await repo.init();
    return repo;
  }

  /**
   * Creates a bare repository under the root. Returns its native path.
   *
   * Used to mimic a remote origin.
   */
  async bare(name: string): Promise<string> {
    const nativePath = path.join(this.nativeRoot, name);
    await new Git(this.nativeRoot, Number.POSITIVE_INFINITY).run(['init', '--quiet', '--bare', nativePath]);
    return nativePath;
  }

  /**
   * Opens a repository that exists under the root.
   */
  open(name: string): Repo {
    return new Repo(path.join(this.nativeRoot, name));
  }
}
