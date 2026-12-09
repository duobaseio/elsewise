import fs from 'node:fs';
import { writeJsonSync } from '@elsewise/core/node';
import { Code, TransportError } from '@elsewise/transport';
import * as z from 'zod';
import { errnoOf, fsToTransportError } from '../fs/error';
import type { SettingUpdate } from '../gen/elsewise/daemon/settings/v1/settings_pb';

const JSON_OBJECT = z.record(z.string(), z.unknown());

/**
 * An update whose path is a setting and whose value the setting accepts.
 */
export interface ValidSettingUpdate {
  path: readonly string[];

  /**
   * The setting's new value as its schema returns it, or `undefined` to remove the setting from the file.
   */
  value: unknown;
}

/**
 * Returns `updates` with their values as the settings of `schema` read them, or as they are without a `schema`.
 *
 * Fails with INVALID_ARGUMENT if a path is empty or not a setting, or a value is not valid JSON.
 */
export function validateSettingUpdates(
  schema: z.core.$ZodType | undefined,
  updates: readonly SettingUpdate[],
): ValidSettingUpdate[] {
  return updates.map((update) => {
    const name = update.path.join('.');
    if (schema === undefined ? update.path.length === 0 : settingAt(schema, update.path) === undefined) {
      throw new TransportError(Code.INVALID_ARGUMENT, `"${name}" is not a setting`);
    }

    if (update.value.case === undefined) {
      throw new TransportError(Code.INVALID_ARGUMENT, `"${name}" has no value`);
    }

    if (update.value.case === 'unset') {
      return { path: update.path, value: undefined };
    }

    let value: unknown;
    try {
      value = JSON.parse(update.value.value);
    } catch {
      throw new TransportError(Code.INVALID_ARGUMENT, `the value of "${name}" is not JSON`);
    }

    return { path: update.path, value: schema === undefined ? value : read(schema, update.path, value) };
  });
}

/**
 * Returns `value` as the setting at `path` reads it.
 *
 * Fails with INVALID_ARGUMENT if `value`, or a value nested in it, is not a setting or is invalid for its setting.
 */
function read(schema: z.core.$ZodType, path: readonly string[], value: unknown): unknown {
  const name = path.join('.');
  const setting = settingAt(schema, path);
  if (setting === undefined) {
    throw new TransportError(Code.INVALID_ARGUMENT, `"${name}" is not a setting`);
  }

  const result = z.safeParse(setting, value);
  if (!result.success) {
    throw new TransportError(
      Code.INVALID_ARGUMENT,
      `the value of "${name}" is invalid: ${z.prettifyError(result.error)}`,
    );
  }

  const container = containerOf(setting);
  if ((container instanceof z.ZodObject || container instanceof z.ZodRecord) && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value ?? {})) {
      read(schema, [...path, key], nested);
    }
  }

  return result.data;
}

/**
 * Returns the schema of the setting at `path` without its fallback, or `undefined` if `path` is not a setting.
 */
function settingAt(schema: z.core.$ZodType, path: readonly string[]): z.core.$ZodType | undefined {
  let current = schema;
  let section = true;
  for (const key of path) {
    const container = containerOf(current);
    let next: z.core.$ZodType | undefined;
    if (container instanceof z.ZodObject) {
      next = Object.hasOwn(container.shape, key) ? container.shape[key] : undefined;
      section = true;
    } else if (container instanceof z.ZodRecord) {
      next = z.safeParse(container.keyType, key).success ? container.valueType : undefined;
      section = false;
    }
    if (next === undefined) {
      return undefined;
    }

    current = next;
  }

  const setting = required(current);
  return section && containerOf(setting) instanceof z.ZodObject ? undefined : setting;
}

/**
 * Returns the object or record `schema` reads once its fallback, preprocessing and transform are set aside, or the
 * schema it reads otherwise.
 */
function containerOf(schema: z.core.$ZodType): z.core.$ZodType {
  let current = required(schema);
  while (current instanceof z.ZodPipe) {
    current = required(current.in instanceof z.ZodTransform ? current.out : current.in);
  }

  return current;
}

/**
 * Returns `schema` without its fallback and with its value required.
 */
function required(schema: z.core.$ZodType): z.core.$ZodType {
  let current = schema;
  while (current instanceof z.ZodLazy || current instanceof z.ZodCatch || current instanceof z.ZodOptional) {
    current = current.unwrap();
  }

  return current;
}

/**
 * Applies `updates` in order to the settings in `file` and returns the file's new content.
 *
 * The keys the updates do not name are kept as they are, and a missing file is created with its folders.
 *
 * Fails with FAILED_PRECONDITION if the file is not a JSON object.
 */
export function writeSettingUpdates(file: string, updates: readonly ValidSettingUpdate[]): Record<string, unknown> {
  let text = '{}';
  try {
    text = fs.readFileSync(file, 'utf8');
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

  for (const update of updates) {
    const last = update.path[update.path.length - 1];
    let target: Record<string, unknown> | undefined = raw;
    for (const key of update.path.slice(0, -1)) {
      const child: Record<string, unknown> | undefined =
        JSON_OBJECT.safeParse(target[key]).data ?? (update.value === undefined ? undefined : {});
      if (child === undefined) {
        target = undefined;
        break;
      }

      // The parsed section is a copy, which replaces the one it was read from.
      target[key] = child;
      target = child;
    }

    if (target === undefined) {
      continue;
    }
    if (update.value === undefined) {
      delete target[last];
    } else {
      target[last] = update.value;
    }
  }

  try {
    writeJsonSync(file, raw);
  } catch (error) {
    throw fsToTransportError(error);
  }

  return raw;
}
