/**
 * Based on the Program Status Protocol (OSC 7501), revision 0.4.
 * https://www.superlogical.com/rex/docs/build/program-status
 */

import type { ProgramStatus } from '@elsewise/daemon-plugin';
import { Code, TransportError } from '@elsewise/transport';

/**
 * What a program reports through OSC 7501.
 */
export type StatusReport = { case: 'status'; value: ProgramStatus } | { case: 'clear'; id: string };

/**
 * The reply to a program that asks whether the terminal takes OSC 7501.
 */
export const STATUS_SUPPORT = '\x1b]7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth\x1b\\';

const MAX_REPORT_BYTES = 4096;
const MAX_STATUSES = 256;
const MAX_ID_BYTES = 128;
const MAX_ID_DEPTH = 8;
const MAX_TITLE_BYTES = 192;
const MAX_MESSAGE_BYTES = 2048;

const KEY = /^[a-z]{1,16}$/;
const VALUE = /^[A-Za-z0-9_.,+/=-]*$/;
const NAME = /^[A-Za-z0-9_.+-]{1,32}$/;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const PROGRESS = /^\d{1,3}$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: Required by OSC 7501.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

const STATES = {
  idle: 'idle',
  working: 'working',
  done: 'done',
  blocked: 'blocked',
  error: 'failed',
} as const satisfies Record<string, ProgramStatus['state']>;

const WAITING_FOR = ['permission', 'question', 'auth'] as const;

/**
 * Returns whether `data` is a OSC 7501 query sequence.
 */
export function isStatusQuery(data: string): boolean {
  return data.trim() === '?';
}

/**
 * Returns what `data` in an OSC 7501 sequence reports. Returns undefined if the protocol ignores it.
 */
export function parseStatusReport(data: string): StatusReport | undefined {
  if (Buffer.byteLength(data) > MAX_REPORT_BYTES) {
    return undefined;
  }
  const pairs = new Map<string, string>();
  for (const pair of data.split(':')) {
    const separator = pair.indexOf('=');
    const key = pair.slice(0, Math.max(separator, 0)).trim();
    const value = pair.slice(separator + 1).trim();
    if (separator !== -1 && KEY.test(key) && VALUE.test(value)) {
      pairs.set(key, value);
    } else if (key === 'id') {
      return undefined;
    }
  }

  const id = pairs.get('id') ?? '';
  if (pairs.has('id') && !isId(id)) {
    return undefined;
  }
  const reported = pairs.get('state');
  if (reported === 'clear') {
    return { case: 'clear', id };
  }
  if (reported === undefined || !Object.hasOwn(STATES, reported)) {
    return undefined;
  }
  const state = STATES[reported as keyof typeof STATES];
  const title = decodeText(pairs.get('title'), MAX_TITLE_BYTES);
  const message = decodeText(pairs.get('msg'), MAX_MESSAGE_BYTES);
  if (title === undefined || message === undefined) {
    return undefined;
  }

  const app = pairs.get('app') ?? '';
  const details = { id, app: NAME.test(app) ? app : '', title, message };
  const progress = progressOf(pairs.get('progress'));
  switch (state) {
    case 'working':
      return { case: 'status', value: { ...details, state, progress } };
    case 'blocked': {
      const waitingFor = WAITING_FOR.find((kind) => kind === pairs.get('kind'));
      return { case: 'status', value: { ...details, state, waitingFor, progress } };
    }
    default:
      return { case: 'status', value: { ...details, state } };
  }
}

/**
 * The statuses the programs in a terminal report.
 */
export class ProgramStatuses {
  readonly #statuses = new Map<string, ProgramStatus>();

  /**
   * Returns the statuses sorted by id. A status without an app takes that of the nearest status it is nested under.
   */
  list(): ProgramStatus[] {
    return [...this.#statuses.keys()]
      .sort()
      .map((id) => ({ ...(this.#statuses.get(id) as ProgramStatus), app: this.#appOf(id) }));
  }

  /**
   * Applies the report. Returns whether a status changed.
   */
  apply(report: StatusReport): boolean {
    if (report.case === 'clear') {
      return this.#delete((id) => report.id === '' || id === report.id || id.startsWith(`${report.id}/`));
    }
    const id = report.value.id ?? '';
    this.#statuses.delete(id);
    this.#statuses.set(id, report.value);
    if (this.#statuses.size > MAX_STATUSES) {
      const [oldest] = this.#statuses.keys();
      this.#statuses.delete(oldest as string);
    }
    return true;
  }

  /**
   * Deletes the statuses of work that ended with its program (e.g. `working` and `blocked`). Returns whether a status
   * was deleted.
   */
  settle(): boolean {
    return this.#delete((id) => {
      const state = this.#statuses.get(id)?.state;
      return state === 'working' || state === 'blocked';
    });
  }

  /**
   * Deletes every status. Returns whether a status was deleted.
   */
  clear(): boolean {
    return this.#delete(() => true);
  }

  #delete(matches: (id: string) => boolean): boolean {
    const ids = [...this.#statuses.keys()].filter(matches);
    for (const id of ids) {
      this.#statuses.delete(id);
    }
    return ids.length > 0;
  }

  #appOf(id: string): string {
    for (let path = id; ; path = path.slice(0, Math.max(path.lastIndexOf('/'), 0))) {
      const app = this.#statuses.get(path)?.app;
      if (app || path === '') {
        return app ?? '';
      }
    }
  }
}

/**
 * Returns the status and guards against fields the protocol refuses.
 */
export function guardStatus(status: ProgramStatus): ProgramStatus {
  const { id = '', app = '', title = '', message = '' } = status;
  if (id !== '' && !isId(id)) {
    throw new TransportError(Code.INVALID_ARGUMENT, 'the status has an invalid id');
  }
  if (app !== '' && !NAME.test(app)) {
    throw new TransportError(Code.INVALID_ARGUMENT, 'the status has an invalid app');
  }
  if (!isValidText(title, MAX_TITLE_BYTES)) {
    throw new TransportError(Code.INVALID_ARGUMENT, 'the status has an invalid title');
  }
  if (!isValidText(message, MAX_MESSAGE_BYTES)) {
    throw new TransportError(Code.INVALID_ARGUMENT, 'the status has an invalid message');
  }
  if ('progress' in status && status.progress !== undefined && status.progress > 100) {
    throw new TransportError(Code.INVALID_ARGUMENT, 'the status has an invalid progress');
  }
  return status;
}

function isId(id: string): boolean {
  const segments = id.split('/');
  return id.length <= MAX_ID_BYTES && segments.length <= MAX_ID_DEPTH && segments.every((part) => NAME.test(part));
}

function isValidText(text: string, maxBytes: number): boolean {
  return Buffer.byteLength(text) <= maxBytes && !CONTROL.test(text);
}

/**
 * Returns the text `value` encodes, empty for no value. Returns undefined if the protocol refuses the text.
 */
function decodeText(value: string | undefined, maxBytes: number): string | undefined {
  if (value === undefined || value === '') {
    return '';
  }
  if (!BASE64.test(value) || value.replace(/=+$/, '').length % 4 === 1) {
    return undefined;
  }
  const bytes = Buffer.from(value, 'base64');
  if (bytes.byteLength > maxBytes) {
    return undefined;
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
  return CONTROL.test(text) ? undefined : text;
}

function progressOf(value: string | undefined): number | undefined {
  if (value === undefined || !PROGRESS.test(value)) {
    return undefined;
  }
  const progress = Number(value);
  return progress <= 100 ? progress : undefined;
}
