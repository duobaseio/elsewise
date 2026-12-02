import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as z from 'zod';
import { loadSettings } from './settings';

const Settings = z.object({ size: z.int().catch(13), name: z.string().catch('') });
const DEFAULTS = { size: 0, name: 'defaults' };

let root: string;
let file: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'elsewise-'));
  file = path.join(root, 'settings.json');
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

describe('loadSettings', () => {
  test('reads file through schema', () => {
    fs.writeFileSync(file, JSON.stringify({ size: 16, name: 7, extra: true }));

    expect(loadSettings(file, Settings, DEFAULTS)).toEqual({ size: 16, name: '' });
  });

  test('reads missing file as empty object', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(loadSettings(file, Settings, DEFAULTS)).toEqual({ size: 13, name: '' });
    expect(error).not.toHaveBeenCalled();
  });

  test('reads unparseable file as empty object, logging', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    fs.writeFileSync(file, '{not json');

    expect(loadSettings(file, Settings, DEFAULTS)).toEqual({ size: 13, name: '' });
    expect(error).toHaveBeenCalledOnce();
  });

  test('reads unreadable file as empty object, logging', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    fs.mkdirSync(file);

    expect(loadSettings(file, Settings, DEFAULTS)).toEqual({ size: 13, name: '' });
    expect(error).toHaveBeenCalledOnce();
  });

  test('returns defaults for refused settings', () => {
    fs.writeFileSync(file, '[]');

    expect(loadSettings(file, Settings, DEFAULTS)).toBe(DEFAULTS);
  });
});
