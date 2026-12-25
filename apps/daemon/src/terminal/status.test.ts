import type { ProgramStatus } from '@elsewise/daemon-plugin';
import { Code } from '@elsewise/transport';
import { describe, expect, test } from 'vitest';
import { guardStatus, isStatusQuery, ProgramStatuses, parseStatusReport, type StatusReport } from './status';

function base64(text: string): string {
  return Buffer.from(text).toString('base64');
}

function status(data: string): StatusReport {
  const report = parseStatusReport(data);
  if (!report) {
    throw new Error(`${data} is not a report`);
  }
  return report;
}

describe('isStatusQuery', () => {
  test('tells a query from a report', () => {
    expect(isStatusQuery(' ? ')).toBe(true);
    expect(isStatusQuery('state=idle')).toBe(false);
  });
});

describe('parseStatusReport', () => {
  test('returns the status with its texts decoded', () => {
    expect(
      parseStatusReport(`state=working:app=brew:title=${base64('Brew')}:msg=${base64('Installing ünits')}`),
    ).toEqual({
      case: 'status',
      value: { id: '', state: 'working', app: 'brew', title: 'Brew', message: 'Installing ünits', progress: undefined },
    });
  });

  test('returns error as failed', () => {
    expect(parseStatusReport('state=error')).toMatchObject({ value: { state: 'failed' } });
  });

  test('returns what a blocked program waits for and its progress', () => {
    expect(parseStatusReport('state=blocked:kind=permission:progress=40:id=agents/2')).toMatchObject({
      value: { id: 'agents/2', state: 'blocked', waitingFor: 'permission', progress: 40 },
    });
    expect(parseStatusReport('state=blocked:kind=coffee:progress=101')).toMatchObject({
      value: { waitingFor: undefined, progress: undefined },
    });
  });

  test('leaves out the progress of a state that has none', () => {
    expect(parseStatusReport('state=done:progress=40:kind=auth')).toEqual({
      case: 'status',
      value: { id: '', state: 'done', app: '', title: '', message: '' },
    });
  });

  test('returns a clear with its id', () => {
    expect(parseStatusReport('state=clear')).toEqual({ case: 'clear', id: '' });
    expect(parseStatusReport('state=clear:id=us-east')).toEqual({ case: 'clear', id: 'us-east' });
  });

  test('skips a malformed pair, an unknown key and an invalid app', () => {
    expect(parseStatusReport(' state = idle :nonsense:colour=red:app=not a name:STATE=done')).toEqual({
      case: 'status',
      value: { id: '', state: 'idle', app: '', title: '', message: '' },
    });
  });

  test('takes the last value of a repeated key', () => {
    expect(parseStatusReport('state=idle:state=done')).toMatchObject({ value: { state: 'done' } });
  });

  test.each([
    ['no state', 'app=brew'],
    ['an unknown state', 'state=sleeping'],
    ['an empty id', 'state=idle:id='],
    ['an id with an empty segment', 'state=idle:id=agents//2'],
    ['an id with a character that is not allowed', 'state=clear:id=a@b'],
    ['an id nested too deep', 'state=idle:id=a/b/c/d/e/f/g/h/i'],
    ['a text that is not base64', 'state=idle:msg=a'],
    ['a text that is not UTF-8', `state=idle:msg=${Buffer.from([0xff]).toString('base64')}`],
    ['a text with a control character', `state=idle:msg=${base64('a\nb')}`],
    ['a title that is too long', `state=idle:title=${base64('a'.repeat(193))}`],
    ['a report that is too long', `state=idle:${'x'.repeat(4096)}`],
  ])('ignores a report with %s', (_name, data) => {
    expect(parseStatusReport(data)).toBeUndefined();
  });
});

describe('ProgramStatuses', () => {
  describe('list', () => {
    test('lists the statuses sorted by id', () => {
      const statuses = new ProgramStatuses();
      expect(statuses.apply(status('state=working:id=b'))).toBe(true);
      statuses.apply(status('state=idle'));
      statuses.apply(status('state=done:id=a'));
      expect(statuses.list().map(({ id }) => id)).toEqual(['', 'a', 'b']);
    });

    test('gives a status without an app that of the nearest status it is nested under', () => {
      const statuses = new ProgramStatuses();
      statuses.apply(status('state=idle:app=claude-code'));
      statuses.apply(status('state=working:id=agents/2'));
      statuses.apply(status('state=working:id=tools:app=make'));
      statuses.apply(status('state=working:id=tools/build'));
      expect(statuses.list().map(({ id, app }) => [id, app])).toEqual([
        ['', 'claude-code'],
        ['agents/2', 'claude-code'],
        ['tools', 'make'],
        ['tools/build', 'make'],
      ]);
    });
  });

  describe('apply', () => {
    test('replaces the whole status', () => {
      const statuses = new ProgramStatuses();
      statuses.apply(status(`state=working:progress=40:msg=${base64('Building')}`));
      statuses.apply(status('state=working'));
      expect(statuses.list()).toEqual([
        { id: '', state: 'working', app: '', title: '', message: '', progress: undefined },
      ]);
    });

    test('clears a status with every status nested under it', () => {
      const statuses = new ProgramStatuses();
      for (const id of ['agents', 'agents/1', 'agents/2/tools', 'agents-old/1']) {
        statuses.apply(status(`state=working:id=${id}`));
      }
      statuses.apply(status('state=idle'));
      expect(statuses.apply(status('state=clear:id=agents'))).toBe(true);
      expect(statuses.list().map(({ id }) => id)).toEqual(['', 'agents-old/1']);
      expect(statuses.apply(status('state=clear:id=agents'))).toBe(false);
    });

    test('clears every status without an id', () => {
      const statuses = new ProgramStatuses();
      statuses.apply(status('state=idle'));
      statuses.apply(status('state=working:id=agents/1'));
      statuses.apply(status('state=clear'));
      expect(statuses.list()).toEqual([]);
    });

    test('deletes the status set longest ago once there are too many', () => {
      const statuses = new ProgramStatuses();
      for (let number = 0; number < 256; number++) {
        statuses.apply(status(`state=working:id=${number}`));
      }
      statuses.apply(status('state=working:id=0'));
      statuses.apply(status('state=working:id=new'));
      const ids = statuses.list().map(({ id }) => id);
      expect(ids).toHaveLength(256);
      expect(ids).toContain('0');
      expect(ids).not.toContain('1');
    });
  });

  describe('settle', () => {
    test('settles the statuses that are working or blocked', () => {
      const statuses = new ProgramStatuses();
      statuses.apply(status('state=working'));
      statuses.apply(status('state=blocked:id=a'));
      statuses.apply(status('state=done:id=b'));
      expect(statuses.settle()).toBe(true);
      expect(statuses.list().map(({ id }) => id)).toEqual(['b']);
      expect(statuses.settle()).toBe(false);
    });
  });

  describe('clear', () => {
    test('clears every status', () => {
      const statuses = new ProgramStatuses();
      statuses.apply(status('state=working'));
      statuses.apply(status('state=done:id=a'));
      expect(statuses.clear()).toBe(true);
      expect(statuses.list()).toEqual([]);
      expect(statuses.clear()).toBe(false);
    });
  });
});

describe('guardStatus', () => {
  test.each<[string, ProgramStatus]>([
    ['id', { id: 'agents//2', state: 'done' }],
    ['app', { app: 'Claude Code', state: 'done' }],
    ['title', { title: 'a'.repeat(193), state: 'done' }],
    ['message', { message: 'Ran the tests\nAll passed', state: 'done' }],
    ['progress', { state: 'working', progress: 150 }],
  ])('fails with INVALID_ARGUMENT for %s the protocol refuses', (field, status) => {
    expect(() => guardStatus(status)).toThrow(
      expect.objectContaining({ code: Code.INVALID_ARGUMENT, message: expect.stringContaining(field) }),
    );
  });

  test('returns a status the protocol takes', () => {
    const details = { id: 'agents/2', app: 'claude-code', title: 'Tests', message: 'Running' };
    const status: ProgramStatus = { ...details, state: 'working', progress: 100 };
    expect(guardStatus(status)).toBe(status);
  });
});
