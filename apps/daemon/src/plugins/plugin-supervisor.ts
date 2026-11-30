import { type ChildProcess, fork } from 'node:child_process';
import type { DataDirectory } from '../directories';

export interface PluginHostOptions {
  /**
   * The native path of the module the plugin host runs.
   */
  module: string;

  /**
   * The initial restart, in milliseconds, after a crash. Doubles with each crash in a window. Defaults to 1 second.
   */
  restartDelayMs?: number;

  /**
   * The number of crashes in a window before the plugin host is no longer restarted. Defaults to 3.
   */
  crashLimit?: number;

  /**
   * The crash windows, in milliseconds. Defaults to 5 minutes.
   */
  crashWindowMs?: number;

  /**
   * The amount of time, in milliseconds, the daemon waits before killing the plugins. Defaults to 20 seconds.
   */
  closeTimeoutMs?: number;
}

/**
 * Runs the plugin host, the process the plugins' daemon parts run in.
 */
export class PluginSupervisor {
  private readonly data: DataDirectory;
  private readonly options: Required<PluginHostOptions>;
  private child: ChildProcess | undefined;
  private crashes: number[] = [];
  private restart: ReturnType<typeof setTimeout> | undefined;
  private closed = false;

  constructor(data: DataDirectory, options: PluginHostOptions) {
    this.data = data;
    this.options = {
      restartDelayMs: 1_000,
      crashLimit: 3,
      crashWindowMs: 5 * 60 * 1_000,
      closeTimeoutMs: 20_000,
      ...options,
    };
  }

  start(): void {
    const child = fork(this.options.module, [this.data.root, String(this.options.closeTimeoutMs)], {
      stdio: ['ignore', 2, 2, 'ipc'],
    });
    this.child = child;

    child.once('error', (error) => {
      console.error('Plugin host failed', error);
      if (child.pid === undefined) {
        this.child = undefined;
      }
    });
    child.once('exit', (code, signal) => {
      this.child = undefined;
      if (this.closed) {
        return;
      }

      const now = Date.now();
      this.crashes = [...this.crashes.filter((at) => now - at < this.options.crashWindowMs), now];
      if (this.crashes.length >= this.options.crashLimit) {
        console.error(`Plugin host exited with ${code ?? signal} and is not restarted: it crashed too often`);
        return;
      }

      console.error(`Plugin host exited with ${code ?? signal}, restarting`);
      this.restart = setTimeout(() => this.start(), this.options.restartDelayMs * 2 ** (this.crashes.length - 1));
    });
  }

  /**
   * Has the plugin host disable its plugins and exit, and kills it if that takes too long.
   */
  async close(): Promise<void> {
    this.closed = true;
    clearTimeout(this.restart);

    const child = this.child;
    if (child === undefined) {
      return;
    }

    const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
    if (child.connected) {
      child.disconnect();
    }
    const kill = setTimeout(() => child.kill('SIGKILL'), this.options.closeTimeoutMs);
    await exited;
    clearTimeout(kill);
  }
}
