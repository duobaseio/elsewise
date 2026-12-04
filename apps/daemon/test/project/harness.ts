import fs from 'node:fs/promises';
import path from 'node:path';
import type { DaemonSettings } from '@elsewise/daemon-plugin';
import { ProjectService } from '../../src/gen/elsewise/daemon/project/v1/project_service_pb';
import { isolateGit, Repo } from '../git/repo';
import { Harness } from '../harness';

/**
 * A harness that starts the project service with a client.
 */
export class ProjectHarness extends Harness<typeof ProjectService> {
  /**
   * Starts a daemon with the project settings and returns the harness.
   */
  static async start(settings?: Partial<DaemonSettings['project']>): Promise<ProjectHarness> {
    const harness = await ProjectHarness.connect(ProjectService, { settings: { project: settings } });
    await isolateGit(harness.nativeRoot);
    await fs.appendFile(
      path.join(harness.nativeRoot, 'gitconfig'),
      '[user]\n\tname = Test\n\temail = test@example.com\n',
    );
    return harness;
  }

  /**
   * Creates and initializes a repository with one commit under the root.
   */
  async repo(name: string): Promise<Repo> {
    const repo = new Repo(path.join(this.nativeRoot, name));
    await repo.init();
    await repo.commit('README.md', `# ${name}\n`);
    return repo;
  }

  /**
   * Opens a repository that exists anywhere.
   */
  open(nativeRoot: string): Repo {
    return new Repo(nativeRoot);
  }
}
