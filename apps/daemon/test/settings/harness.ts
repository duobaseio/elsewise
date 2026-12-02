import { SettingsService } from '../../src/gen/elsewise/daemon/settings/v1/settings_service_pb';
import { Harness } from '../harness';

/**
 * A harness that starts the settings service with a client.
 */
export class SettingsHarness extends Harness<typeof SettingsService> {
  /**
   * Starts a daemon and returns the harness.
   */
  static start(): Promise<SettingsHarness> {
    return SettingsHarness.connect(SettingsService, {});
  }
}
