import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execaSync } from 'execa';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { CliError } from './error';
import { run } from './run';

let folder: string;

const written = () => JSON.parse(fs.readFileSync(path.join(folder, 'args.json'), 'utf8'));

beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ewp-run-test-'));
  fs.writeFileSync(
    path.join(folder, 'write.cjs'),
    "require('node:fs').writeFileSync('args.json', JSON.stringify(process.argv.slice(2)));",
  );
});

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true });
});

test('passes the arguments as they are', () => {
  run('node', ['write.cjs', 'two words', '["linux-x64"]', '$HOME'], { cwd: folder });

  expect(written()).toEqual(['two words', '["linux-x64"]', '$HOME']);
});

test('runs a command in a shell', () => {
  run('node --version && node write.cjs built', [], { cwd: folder, shell: true });

  expect(written()).toEqual(['built']);
});

test('prints the output to stderr', () => {
  const script = "import { run } from './run'; run('node', ['-p', '1 + 1'], { cwd: '.' });";

  const { stdout, stderr } = execaSync('tsx', ['--input-type=module', '--eval', script], {
    cwd: import.meta.dirname,
    preferLocal: true,
  });

  expect({ stdout, stderr }).toEqual({ stdout: '', stderr: '2' });
});

test.each([
  ['node', ['--eval', 'process.exit(1)'], '`node --eval process.exit(1)` failed.'],
  ['missing-program', [], '`missing-program` failed.'],
])('refuses a command that fails: %s %j', (file, args, message) => {
  expect(() => run(file, args, { cwd: folder })).toThrow(CliError);
  expect(() => run(file, args, { cwd: folder })).toThrow(message);
});
