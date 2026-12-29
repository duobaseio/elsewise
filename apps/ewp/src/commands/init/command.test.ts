import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CANCEL_SYMBOL, confirm, log, text } from '@clack/prompts';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CliError } from '../../error';
import { createProgram } from '../../program';
import { run } from '../../run';

vi.mock('@clack/prompts', async (original) => ({
  ...(await original<typeof import('@clack/prompts')>()),
  log: { success: vi.fn(), message: vi.fn(), step: vi.fn(), warn: vi.fn() },
  text: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock('../../run', () => ({ run: vi.fn() }));

const cwd = process.cwd();
let folder: string;

const ewpInit = (...args: string[]) => createProgram().parseAsync(['init', ...args], { from: 'user' });
const manifest = () => JSON.parse(fs.readFileSync(path.join(folder, 'todo', 'manifest.json'), 'utf8'));
const nextSteps = () => vi.mocked(log.message).mock.lastCall?.[0];

function terminal(stdin: boolean, stderr: boolean): void {
  vi.spyOn(process, 'stdin', 'get').mockReturnValue({ isTTY: stdin } as typeof process.stdin);
  vi.spyOn(process, 'stderr', 'get').mockReturnValue({ isTTY: stderr } as typeof process.stderr);
}

beforeEach(() => {
  vi.resetAllMocks();
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-init-'));
  process.chdir(folder);
  vi.spyOn(process, 'exit').mockImplementation((code) => {
    throw new Error(`exited with ${code}`);
  });
});

afterEach(() => {
  process.chdir(cwd);
  vi.restoreAllMocks();
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('ewp init', () => {
  describe('in a terminal', () => {
    beforeEach(() => terminal(true, true));

    test('asks for the id, the daemon part and a git repository', async () => {
      vi.mocked(text).mockResolvedValueOnce('@acme/todo');
      vi.mocked(confirm).mockResolvedValueOnce(true).mockResolvedValueOnce(true);

      await ewpInit();

      expect(manifest()).toMatchObject({ id: '@acme/todo', daemon: {} });
      expect(run).toHaveBeenCalledWith('git', ['init', '--quiet'], { cwd: 'todo' });
    });

    test('asks on stderr', async () => {
      vi.mocked(text).mockResolvedValueOnce('@acme/todo');
      vi.mocked(confirm).mockResolvedValue(false);

      await ewpInit();

      for (const [options] of [...vi.mocked(text).mock.calls, ...vi.mocked(confirm).mock.calls]) {
        expect(options.output).toBe(process.stderr);
      }
    });

    test('creates nothing when a question is cancelled', async () => {
      vi.mocked(text).mockResolvedValueOnce('@acme/todo');
      vi.mocked(confirm).mockResolvedValueOnce(CANCEL_SYMBOL);

      await expect(ewpInit()).rejects.toThrow('exited with 1');
      expect(fs.readdirSync(folder)).toEqual([]);
    });
  });

  describe.each([
    [false, true],
    [true, false],
  ])('without a terminal (stdin %s, stderr %s)', (stdin, stderr) => {
    beforeEach(() => terminal(stdin, stderr));

    test('refuses a missing id', async () => {
      await expect(ewpInit()).rejects.toThrow("Give the plugin's id");
    });

    test('adds a daemon part only with --daemon', async () => {
      await ewpInit('@acme/todo');
      expect(manifest().daemon).toBeUndefined();

      await ewpInit('@acme/todo', 'other', '--daemon');
      expect(fs.readdirSync(path.join(folder, 'other'))).toContain('daemon');
    });
  });

  test.each(['todo', '@acme', '@Acme/todo', '@acme/to do'])('refuses the id %j', async (id) => {
    const stderr = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    await expect(ewpInit(id)).rejects.toThrow('exited with 1');
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('Expected a scope and a name'));
  });

  test('installs the dependencies', async () => {
    await ewpInit('@acme/todo', '--no-daemon', '--no-git');

    expect(run).toHaveBeenCalledWith('pnpm', ['install'], { cwd: 'todo' });
    expect(nextSteps()).not.toContain('pnpm install');
  });

  test('keeps the files when git and pnpm fail', async () => {
    vi.mocked(run).mockImplementation((file) => {
      throw new CliError(`${file} failed.`);
    });

    await ewpInit('@acme/todo', '--no-daemon', '--git');

    expect(manifest().id).toBe('@acme/todo');
    expect(nextSteps()).toContain('pnpm install');
  });
});
