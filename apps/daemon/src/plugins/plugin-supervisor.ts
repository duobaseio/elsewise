import { type ChildProcess, fork } from 'node:child_process';
import type { DaemonSettings } from '@elsewise/daemon-plugin';
import { Channel, Code, IpcWire, type ResponderStream, TransportError } from '@elsewise/transport';
import type { DataDirectory } from '../directories';

export interface PluginHostOptions {
  /**
   * The native path of the module the plugin host runs.
   */
  module: string;
}

/**
 * Runs the plugin host, the process the plugins' daemon parts run in.
 */
export class PluginSupervisor {
  readonly #data: DataDirectory;
  readonly #options: PluginHostOptions;
  readonly #settings: () => DaemonSettings['plugins'];
  readonly #register: (channel: Channel) => void;
  #host: { child: ChildProcess; channel: Channel | undefined; closeTimeout: number } | undefined;
  #crashes: number[] = [];
  #restart: ReturnType<typeof setTimeout> | undefined;
  #closed = false;

  constructor(
    data: DataDirectory,
    options: PluginHostOptions,
    settings: () => DaemonSettings['plugins'],
    register: (channel: Channel) => void,
  ) {
    this.#data = data;
    this.#options = options;
    this.#settings = settings;
    this.#register = register;
  }

  start(): void {
    const { closeTimeout, crashWindow, crashLimit, restartDelay } = this.#settings();
    const child = fork(this.#options.module, [this.#data.root, String(closeTimeout)], {
      stdio: ['ignore', 2, 2, 'ipc'],
      serialization: 'advanced',
    });
    const channel = child.connected ? new Channel(new IpcWire(child), { parity: 'even' }) : undefined;
    if (channel !== undefined) {
      this.#register(channel);
    }
    this.#host = { child, channel, closeTimeout };

    child.once('error', (error) => {
      console.error('Plugin host failed', error);
      if (child.pid === undefined) {
        this.#host = undefined;
      }
    });
    child.once('exit', (code, signal) => {
      this.#host = undefined;
      if (this.#closed) {
        return;
      }

      const now = Date.now();
      this.#crashes = [...this.#crashes.filter((at) => now - at < crashWindow), now];
      if (this.#crashes.length >= crashLimit) {
        console.error(`Plugin host exited with ${code ?? signal} and is not restarted: it crashed too often`);
        return;
      }

      console.error(`Plugin host exited with ${code ?? signal}, restarting`);
      this.#restart = setTimeout(() => this.start(), restartDelay * 2 ** (this.#crashes.length - 1));
    });
  }

  /**
   * Passes `incoming` on to the plugin host: opens a stream to the same method there and copies the messages both
   * ways, unread.
   *
   * Throws `Code.UNAVAILABLE` if the plugin host is not running.
   */
  async forward(incoming: ResponderStream): Promise<void> {
    const channel = this.#host?.channel;
    if (channel === undefined) {
      throw new TransportError(Code.UNAVAILABLE, 'The plugin host is not running');
    }

    const outgoing = channel.open(incoming.method);
    incoming.signal.addEventListener('abort', () => outgoing.cancel(), { once: true });
    void (async () => {
      for await (const message of incoming.requests) {
        await outgoing.send(message);
      }
      outgoing.close();
    })().catch(() => outgoing.cancel());

    for await (const message of outgoing.responses) {
      await incoming.send(message);
    }
  }

  /**
   * Has the plugin host disable its plugins and exit, and kills it if that takes too long.
   */
  async close(): Promise<void> {
    this.#closed = true;
    clearTimeout(this.#restart);

    if (this.#host === undefined) {
      return;
    }

    const { child, channel, closeTimeout } = this.#host;

    const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
    channel?.close();
    const kill = setTimeout(() => child.kill('SIGKILL'), closeTimeout);
    await exited;
    clearTimeout(kill);
  }
}
