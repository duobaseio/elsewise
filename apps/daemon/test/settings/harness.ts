import fs from 'node:fs/promises';
import path from 'node:path';
import { type Client, createClient } from '@elsewise/transport';
import { ProjectService } from '../../src/gen/elsewise/daemon/project/v1/project_service_pb';
import { SettingsService } from '../../src/gen/elsewise/daemon/settings/v1/settings_service_pb';
import { isolateGit, Repo } from '../git/repo';
import { Harness } from '../harness';

/**
 * A harness that starts the settings service with a client.
 */
export class SettingsHarness extends Harness<typeof SettingsService> {
  /**
   * Starts a daemon and returns the harness.
   */
  static async start(): Promise<SettingsHarness> {
    const harness = await SettingsHarness.connect(SettingsService, {});
    await isolateGit(harness.nativeRoot);
    await fs.appendFile(
      path.join(harness.nativeRoot, 'gitconfig'),
      '[user]\n\tname = Test\n\temail = test@example.com\n',
    );
    return harness;
  }

  /**
   * A client of the project service that is connected to the daemon.
   */
  get projects(): Client<typeof ProjectService> {
    return createClient(this.channel, ProjectService);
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
}
