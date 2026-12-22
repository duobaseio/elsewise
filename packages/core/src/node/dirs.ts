import os from 'node:os';
import path from 'node:path';

const ORGANIZATION = 'duobase';
const APPLICATION = typeof ELSEWISE_PRODUCTION !== 'undefined' && ELSEWISE_PRODUCTION ? 'elsewise' : 'elsewise-dev';

/**
 * Returns the directory where the user-facing settings and configuration live.
 */
export function configLocalDir(): string {
  switch (process.platform) {
    case 'win32':
      return path.join(localAppData(), ORGANIZATION, APPLICATION, 'config');
    case 'darwin':
      return path.join(os.homedir(), 'Library', 'Application Support', `io.${ORGANIZATION}.${APPLICATION}`, 'config');
    default:
      return path.join(xdg('XDG_CONFIG_HOME', '.config'), APPLICATION);
  }
}

/**
 * Returns the directory where the frontend's settings and configuration live.
 */
export function frontendConfigDir(): string {
  return path.join(configLocalDir(), 'frontend');
}

/**
 * Returns the directory where the daemon's settings and configuration live.
 */
export function daemonConfigDir(): string {
  return path.join(configLocalDir(), 'daemon');
}

/**
 * Returns the directory where the command line's settings and credentials live.
 */
export function ewpConfigDir(): string {
  return path.join(configLocalDir(), 'ewp');
}

/**
 * Returns the directory where the application's state lives.
 */
export function dataLocalDir(): string {
  switch (process.platform) {
    case 'win32':
      return path.join(localAppData(), ORGANIZATION, APPLICATION, 'data');
    case 'darwin':
      return path.join(os.homedir(), 'Library', 'Application Support', `io.${ORGANIZATION}.${APPLICATION}`, 'data');
    default:
      return path.join(xdg('XDG_DATA_HOME', '.local/share'), APPLICATION);
  }
}

/**
 * Returns the directory where the frontend's state lives.
 */
export function frontendDataDir(): string {
  return path.join(dataLocalDir(), 'frontend');
}

/**
 * Returns the directory where the daemon's state lives.
 */
export function daemonDataDir(): string {
  return path.join(dataLocalDir(), 'daemon');
}

/**
 * Returns the directory where the projects and workspaces are saved.
 */
export function projectDir(): string {
  return path.join(os.homedir(), APPLICATION);
}

function localAppData(): string {
  const local = process.env.LOCALAPPDATA;
  return local ? local : path.join(os.homedir(), 'AppData', 'Local');
}

function xdg(variable: string, fallback: string): string {
  const home = process.env[variable];
  return home && path.isAbsolute(home) ? home : path.join(os.homedir(), fallback);
}

declare const ELSEWISE_PRODUCTION: boolean | undefined;
