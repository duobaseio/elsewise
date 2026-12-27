import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { createResumeToken, parseResumeReport, type ResumeReport } from './resume';

const TOKEN = 'dummy-token-replace-me';
const NOW = 1795543200;

function base64(text: string): string {
  return Buffer.from(text).toString('base64');
}

function sign(body: string, token = TOKEN): string {
  return `${body}:mac=${createHash('sha256').update(`${body}:${token}`).digest('hex')}`;
}

function parse(data: string): ResumeReport | undefined {
  return parseResumeReport(data, TOKEN, NOW);
}

describe('createResumeToken', () => {
  test('returns a new token each time', () => {
    expect(createResumeToken()).toMatch(/^[A-Za-z0-9_-]{22,64}$/);
    expect(createResumeToken()).not.toBe(createResumeToken());
  });
});

describe('parseResumeReport', () => {
  test('returns the command', () => {
    const session = '/home/user/.local/state/nvim/sessions/8f2c1d.vim';
    expect(
      parse(
        `pid=74877:time=1795543200:argv=bnZpbQ==,LVM=,${base64(session)}:mac=9dbb99bfb856749a87563839d7ce9062818d78cf25909db93f309e0cd3b1909b`,
      ),
    ).toEqual({ time: 1795543200, resume: { program: 'nvim', args: ['-S', session], env: {} } });
  });

  test('returns the folder of the command', () => {
    const report = parse(sign(`pid=1:time=${NOW}:argv=bGF6eWdpdA==:cwd=${base64(process.cwd())}`));
    expect(report?.resume).toEqual({ program: 'lazygit', args: [], env: {}, cwd: process.cwd() });
  });

  test("returns no command for the protocol's clear", () => {
    expect(
      parse('pid=74877:time=1795543200:clear=1:mac=c30603369f98fef581a4098be889175b0c74f0641e49f8b25f4326cb38f97c93'),
    ).toEqual({ time: 1795543200, resume: null });
  });

  test('keeps an empty argument', () => {
    expect(parse(sign(`pid=1:time=${NOW}:argv=bnZpbQ==,,LVM=`))?.resume?.args).toEqual(['', '-S']);
  });

  test('ignores a key the protocol does not have', () => {
    const report = parse(sign(`pid=1:time=${NOW}:argv=bnZpbQ==:later=1:need=argv,cwd`));
    expect(report?.resume?.program).toBe('nvim');
  });

  test.each([
    ['signed with another token', sign(`pid=1:time=${NOW}:argv=bnZpbQ==`, 'another-token-replace-me')],
    ['without a signature', `pid=1:time=${NOW}:argv=bnZpbQ==`],
    ['with its signature first', `${sign('').slice(1)}:pid=1:time=${NOW}:argv=bnZpbQ==`],
    ['sent more than a minute ago', sign(`pid=1:time=${NOW - 61}:argv=bnZpbQ==`)],
    ['sent more than a minute from now', sign(`pid=1:time=${NOW + 61}:argv=bnZpbQ==`)],
    ['without a time', sign('pid=1:argv=bnZpbQ==')],
    ['without a pid', sign(`time=${NOW}:argv=bnZpbQ==`)],
  ])('ignores a report %s', (_, data) => {
    expect(parse(data)).toBeUndefined();
  });

  test.each([
    ['a relative path as its program', `argv=${base64('./run.sh')}`],
    ['an option as its program', `argv=${base64('-rf')}`],
    ['no program', 'argv='],
    ['both a command and a clear', 'argv=bnZpbQ==:clear=1'],
    ['neither a command nor a clear', 'later=1'],
    ['a relative folder', `argv=bnZpbQ==:cwd=${base64('project')}`],
    ['an empty folder', 'argv=bnZpbQ==:cwd='],
    ['a need for a key that is not known', 'argv=bnZpbQ==:need=later'],
    ['a key twice', 'argv=bnZpbQ==:argv=bnZpbQ=='],
    ['a pair without a value', 'argv=bnZpbQ==:later'],
    ['an argument that is not base64', 'argv=bnZpbQ==,a'],
    ['an argument with a line break', `argv=bnZpbQ==,${base64('a\nb')}`],
  ])('returns no command for a report that has %s', (_, body) => {
    expect(parse(sign(`pid=1:time=${NOW}:${body}`))).toEqual({ time: NOW, resume: null });
  });

  test.runIf(process.platform === 'win32').each([
    ['C:\\Tools\\nvim.exe', true],
    ['C:/Tools/nvim.exe', true],
    ['\\\\server\\share\\nvim.exe', true],
    ['nvim.exe', true],
    ['\\Tools\\nvim.exe', false],
    ['/Tools/nvim.exe', false],
    ['C:nvim.exe', false],
    ['Tools\\nvim.exe', false],
  ])('takes %s as a program on Windows: %s', (program, taken) => {
    const report = parse(sign(`pid=1:time=${NOW}:argv=${base64(program)}`));
    expect(report?.resume?.program).toBe(taken ? program : undefined);
  });
});
