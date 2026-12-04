import type { DaemonSettings } from '@elsewise/daemon-plugin';
import { FileSystemService } from '../../src/gen/elsewise/daemon/file_system/v1/file_system_service_pb';
import { Harness } from '../harness';

/**
 * A harness that starts the fs service with a client.
 */
export class FileSystemHarness extends Harness<typeof FileSystemService> {
  /**
   * Starts a daemon with the file system settings and returns the harness.
   */
  static start(settings?: Partial<DaemonSettings['fileSystem']>): Promise<FileSystemHarness> {
    return FileSystemHarness.connect(FileSystemService, { settings: { fileSystem: settings } });
  }
}
