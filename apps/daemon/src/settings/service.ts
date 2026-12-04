import fs from 'node:fs';
import { loadSettings, writeJsonSync } from '@elsewise/core/node';
import { DaemonSettings, DEFAULT_DAEMON_SETTINGS } from '@elsewise/daemon-plugin';
import { Code, type HandlerContext, type ServiceImpl, TransportError } from '@elsewise/transport';
import * as z from 'zod';
import type { ConfigDirectory } from '../directories';
import { errnoOf, fsToTransportError } from '../fs/error';
import type {
  SettingsService,
  UpdateSettingsRequest,
  WatchSettingsRequest,
} from '../gen/elsewise/daemon/settings/v1/settings_service_pb';

const JSON_OBJECT = z.record(z.string(), z.unknown());

/**
 * The `SettingsService`.
 */
export class SettingsServiceImpl implements ServiceImpl<typeof SettingsService> {
  readonly #directory: ConfigDirectory;
  readonly #observers = new Set<(settings: DaemonSettings) => void>();
  #current: DaemonSettings;

  constructor(directory: ConfigDirectory) {
    this.#directory = directory;
    this.#current = loadSettings(directory.settings, DaemonSettings, DEFAULT_DAEMON_SETTINGS);
  }

  /**
   * The current settings.
   */
  get current(): DaemonSettings {
    return this.#current;
  }

  async *watchSettings(_request: WatchSettingsRequest, { signal }: HandlerContext) {
    let dirty = true;
    let wake: (() => void) | undefined;
    const mark = () => {
      dirty = true;
      wake?.();
    };
    const observer = this.observe(mark);
    signal.addEventListener('abort', mark, { once: true });

    let last: string | undefined;
    try {
      while (!signal.aborted) {
        if (dirty) {
          dirty = false;
          const settings = JSON.stringify(this.#current);
          if (settings !== last) {
            last = settings;
            yield { settings };
          }
          continue;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        wake = undefined;
      }
    } finally {
      signal.removeEventListener('abort', mark);
      observer.close();
    }
  }

  getSettings() {
    return { settings: JSON.stringify(this.#current) };
  }

  updateSettings(request: UpdateSettingsRequest) {
    const edits = request.edits.map((edit) => {
      const name = edit.path.join('.');
      const setting = this.#setting(edit.path);
      if (setting === undefined) {
        throw new TransportError(Code.INVALID_ARGUMENT, `"${name}" is not a setting`);
      }

      let value: unknown;
      try {
        value = JSON.parse(edit.value);
      } catch {
        throw new TransportError(Code.INVALID_ARGUMENT, `the value of "${name}" is not JSON`);
      }

      const result = z.safeParse(setting, value);
      if (!result.success) {
        throw new TransportError(
          Code.INVALID_ARGUMENT,
          `the value of "${name}" is invalid: ${z.prettifyError(result.error)}`,
        );
      }

      return { path: edit.path, value: result.data };
    });

    let text = '{}';
    try {
      text = fs.readFileSync(this.#directory.settings, 'utf8');
    } catch (error) {
      if (errnoOf(error) !== 'ENOENT') {
        throw fsToTransportError(error);
      }
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new TransportError(Code.FAILED_PRECONDITION, 'the settings file is not JSON');
    }

    const raw = JSON_OBJECT.safeParse(parsed).data;
    if (raw === undefined) {
      throw new TransportError(Code.FAILED_PRECONDITION, 'the settings file is not a JSON object');
    }

    for (const edit of edits) {
      let target = raw;
      for (const key of edit.path.slice(0, -1)) {
        const child = JSON_OBJECT.safeParse(target[key]).data ?? {};
        target[key] = child;
        target = child;
      }
      target[edit.path[edit.path.length - 1]] = edit.value;
    }

    try {
      writeJsonSync(this.#directory.settings, raw);
    } catch (error) {
      throw fsToTransportError(error);
    }

    this.#update(DaemonSettings.safeParse(raw).data ?? DEFAULT_DAEMON_SETTINGS);
    return {};
  }

  /**
   * Calls `observer` with the settings whenever they change until the returned object is closed.
   */
  observe(observer: (settings: DaemonSettings) => void): { close(): void } {
    const registered = (settings: DaemonSettings) => observer(settings);
    this.#observers.add(registered);
    return {
      close: () => {
        this.#observers.delete(registered);
      },
    };
  }

  /**
   * Returns the schema of the setting at `path` without its fallback, or undefined if `path` is not a setting.
   *
   * A setting is a field with a fallback. One key past a record setting is a value of the record.
   */
  #setting(path: readonly string[]): z.core.$ZodType | undefined {
    let schema: z.core.$ZodType = DaemonSettings;
    for (const [index, key] of path.entries()) {
      while (schema instanceof z.ZodLazy || schema instanceof z.ZodPipe) {
        schema = schema instanceof z.ZodLazy ? schema.unwrap() : schema.out;
      }

      const field: z.core.$ZodType | undefined =
        schema instanceof z.ZodObject && Object.hasOwn(schema.shape, key) ? schema.shape[key] : undefined;
      if (field instanceof z.ZodCatch) {
        const setting = field.unwrap();
        const rest = path.length - index - 1;
        if (rest === 0) {
          return setting;
        }

        return rest === 1 && setting instanceof z.ZodRecord && z.safeParse(setting.keyType, path[index + 1]).success
          ? setting.valueType
          : undefined;
      }
      if (field === undefined) {
        return undefined;
      }

      schema = field;
    }

    return undefined;
  }

  #update(settings: DaemonSettings): void {
    if (JSON.stringify(settings) === JSON.stringify(this.#current)) {
      return;
    }

    this.#current = settings;
    for (const observer of this.#observers) {
      observer(settings);
    }
  }
}
