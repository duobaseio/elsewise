/**
 * Based on the Program Resume Protocol (OSC 7577), revision 0.6.
 * https://www.superlogical.com/rex/docs/build/program-resume
 */

import { createHash, randomBytes } from 'node:crypto';
import path from 'node:path';
import { TerminalCommand } from '@elsewise/daemon-plugin';
import { decodeText } from './base64';

/**
 * What a program reports through OSC 7577.
 */
export interface ResumeReport {
  /**
   * When the program sent the report, in seconds since the Unix epoch.
   */
  time: number;

  /**
   * The command that resumes the program. Null if the program cleared it.
   */
  resume: TerminalCommand | null;
}

const MAX_TIME_DIFFERENCE = 60;

const KEYS = ['pid', 'time', 'mac', 'argv', 'cwd', 'clear', 'need'];

const SIGNED = /^(?<body>.+):mac=(?<mac>[0-9a-f]{64})$/;
const PAIR = /^(?<key>[a-z]+)=(?<value>[A-Za-z0-9_.,+/=-]*)$/;
const NUMBER = /^[1-9][0-9]*$/;

/**
 * Returns a new `OSC7577_TOKEN`.
 */
export function createResumeToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Returns what `data` in an OSC 7577 sequence reports. Returns undefined if the message was invalid.
 */
export function parseResumeReport(data: string, token: string, now: number): ResumeReport | undefined {
  const { body = '', mac } = SIGNED.exec(data)?.groups ?? {};
  if (mac !== createHash('sha256').update(`${body}:${token}`).digest('hex')) {
    return undefined;
  }

  const pairs = new Map<string, string>();
  let rejected = false;
  for (const pair of body.split(':')) {
    const { key = '', value = '' } = PAIR.exec(pair)?.groups ?? {};
    rejected ||= key === '' || pairs.has(key);
    pairs.set(key, value);
  }

  const time = pairs.get('time') ?? '';
  if (
    !NUMBER.test(pairs.get('pid') ?? '') ||
    !NUMBER.test(time) ||
    Math.abs(now - Number(time)) > MAX_TIME_DIFFERENCE
  ) {
    return undefined;
  }
  return { time: Number(time), resume: rejected ? null : commandOf(pairs) };
}

function commandOf(pairs: Map<string, string>): TerminalCommand | null {
  const needs = pairs.get('need')?.split(',') ?? [];
  if (pairs.has('clear') || needs.some((key) => !KEYS.includes(key))) {
    return null;
  }
  const [program = '', ...args] = (pairs.get('argv') ?? '').split(',').map(decodeText);
  const cwd = decodeText(pairs.get('cwd') ?? '');
  if (!isProgram(program) || (pairs.has('cwd') && !isAbsolute(cwd ?? ''))) {
    return null;
  }
  return TerminalCommand.safeParse({ program, args, cwd: cwd || undefined }).data ?? null;
}

function isProgram(program: string): boolean {
  return isAbsolute(program) || (path.basename(program) === program && !program.startsWith('-'));
}

function isAbsolute(nativePath: string): boolean {
  return path.isAbsolute(nativePath) && (path.sep === '/' || path.parse(nativePath).root.length > 1);
}
