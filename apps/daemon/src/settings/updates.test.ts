import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { create } from '@bufbuild/protobuf';
import { DaemonSettings } from '@elsewise/daemon-plugin';
import { Code } from '@elsewise/transport';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import * as z from 'zod';
import { SettingUpdateSchema } from '../gen/elsewise/daemon/settings/v1/settings_pb';
import { validateSettingUpdates, writeSettingUpdates } from './updates';

const Settings = z.object({
  editor: z
    .object({
      tabSize: z.int().min(1).optional().catch(undefined),
      indentUnit: z.string().optional().catch(undefined),
      languages: z
        .record(z.string(), z.object({ tabSize: z.int().min(1).optional().catch(undefined) }).catch({}))
        .optional()
        .catch(undefined),
    })
    .optional()
    .catch(undefined),
  fileTree: z
    .object({
      hidden: z
        .array(z.string().min(1))
        .transform((globs) => [...new Set(globs)])
        .optional()
        .catch(undefined),
    })
    .optional()
    .catch(undefined),
});

describe('validateSettingUpdates', () => {
  test('returns value as setting reads it', () => {
    expect(
      validateSettingUpdates(Settings, [
        create(SettingUpdateSchema, {
          path: ['fileTree', 'hidden'],
          value: { case: 'json', value: '["dist/", "dist/"]' },
        }),
      ]),
    ).toEqual([{ path: ['fileTree', 'hidden'], value: ['dist/'] }]);
  });

  test('keeps removal', () => {
    expect(
      validateSettingUpdates(Settings, [
        create(SettingUpdateSchema, { path: ['editor', 'tabSize'], value: { case: 'unset', value: {} } }),
      ]),
    ).toEqual([{ path: ['editor', 'tabSize'], value: undefined }]);
  });

  test('accepts setting under record key', () => {
    expect(
      validateSettingUpdates(Settings, [
        create(SettingUpdateSchema, {
          path: ['editor', 'languages', 'Go', 'tabSize'],
          value: { case: 'json', value: '8' },
        }),
        create(SettingUpdateSchema, {
          path: ['editor', 'languages', 'Go'],
          value: { case: 'json', value: '{"tabSize": 8}' },
        }),
      ]),
    ).toEqual([
      { path: ['editor', 'languages', 'Go', 'tabSize'], value: 8 },
      { path: ['editor', 'languages', 'Go'], value: { tabSize: 8 } },
    ]);
  });

  test.each([
    [Settings, []],
    [Settings, ['editor']],
    [Settings, ['editor', 'lineNumbers']],
    [Settings, ['editor', 'tabSize', 'value']],
    [Settings, ['appearance', 'brightness']],
    [DaemonSettings, ['terminal']],
    [DaemonSettings, ['terminal', 'environment', 'A=B']],
    [DaemonSettings, ['terminal', 'environment', 'EDITOR', 'value']],
  ])('refuses path of %#', (schema, path) => {
    expect(() =>
      validateSettingUpdates(schema, [create(SettingUpdateSchema, { path, value: { case: 'json', value: '1' } })]),
    ).toThrow(expect.objectContaining({ code: Code.INVALID_ARGUMENT }));
  });

  test('refuses value setting refuses without fallback', () => {
    expect(() =>
      validateSettingUpdates(Settings, [
        create(SettingUpdateSchema, { path: ['editor', 'tabSize'], value: { case: 'json', value: '0' } }),
      ]),
    ).toThrow(expect.objectContaining({ code: Code.INVALID_ARGUMENT }));
  });

  test.each([
    [['editor', 'languages', 'Go'], '{"tabSize": 0}'],
    [['editor', 'languages'], '{"Go": {"tabSize": 0}}'],
    [['editor', 'languages', 'Go'], '{"lineNumbers": false}'],
  ])('refuses value of %j with %s nested', (path, value) => {
    expect(() =>
      validateSettingUpdates(Settings, [create(SettingUpdateSchema, { path, value: { case: 'json', value } })]),
    ).toThrow(expect.objectContaining({ code: Code.INVALID_ARGUMENT }));
  });

  test('refuses update without value', () => {
    expect(() =>
      validateSettingUpdates(Settings, [
        create(SettingUpdateSchema, { path: ['editor', 'tabSize'], value: { case: undefined } }),
      ]),
    ).toThrow(expect.objectContaining({ code: Code.INVALID_ARGUMENT }));
  });

  test('refuses value that is not JSON', () => {
    expect(() =>
      validateSettingUpdates(Settings, [
        create(SettingUpdateSchema, { path: ['editor', 'tabSize'], value: { case: 'json', value: 'two' } }),
      ]),
    ).toThrow(expect.objectContaining({ code: Code.INVALID_ARGUMENT }));
  });
});

describe('writeSettingUpdates', () => {
  let folder: string;
  let file: string;

  beforeEach(async () => {
    folder = await fs.mkdtemp(path.join(os.tmpdir(), 'elsewise-edits-'));
    file = path.join(folder, '.elsewise', 'settings.json');
  });

  afterEach(async () => {
    await fs.rm(folder, { recursive: true, force: true });
  });

  test('creates file with its folders', async () => {
    writeSettingUpdates(file, [{ path: ['editor', 'tabSize'], value: 2 }]);

    expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual({ editor: { tabSize: 2 } });
  });

  test('removes setting, keeping its siblings', () => {
    writeSettingUpdates(file, [
      { path: ['editor', 'tabSize'], value: 2 },
      { path: ['editor', 'indentUnit'], value: '\t' },
    ]);

    expect(writeSettingUpdates(file, [{ path: ['editor', 'tabSize'], value: undefined }])).toEqual({
      editor: { indentUnit: '\t' },
    });
  });

  test('adds no section to remove from', () => {
    expect(writeSettingUpdates(file, [{ path: ['editor', 'languages', 'Go', 'tabSize'], value: undefined }])).toEqual(
      {},
    );
  });
});
