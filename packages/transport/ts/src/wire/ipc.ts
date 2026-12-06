import { equals, PING, PONG } from './heartbeat';
import type { Wire } from './index';
import { DEFAULT_HIGH_WATER_MARK } from './socket';

/**
 * Represents a Node IPC channel.
 */
export interface IpcChannel {
  readonly connected: boolean;
  // Absent in a process that was not spawned with an IPC channel.
  send?(message: Uint8Array<ArrayBuffer>, callback: (error: Error | null) => void): boolean;
  disconnect?(): void;
  on(type: 'message', listener: (message: unknown) => void): unknown;
  on(type: 'disconnect', listener: () => void): unknown;
  off(type: 'message', listener: (message: unknown) => void): unknown;
  off(type: 'disconnect', listener: () => void): unknown;
  emit(type: 'message', message: unknown): unknown;
}

export interface IpcWireOptions {
  /**
   * How many outbound bytes the channel may hold unsent before the wire stops being writable.
   *
   * Defaults to `DEFAULT_HIGH_WATER_MARK`.
   */
  highWaterMark?: number;
}

/**
 * The `Wire` over a connected Node IPC channel.
 */
export class IpcWire implements Wire {
  onFrame: ((frame: Uint8Array) => void) | null = null;
  onDrain: (() => void) | null = null;
  onClosed: ((reason?: string) => void) | null = null;
  readonly #process: IpcChannel;
  readonly #highWaterMark: number;
  #unsent = 0; // The bytes handed to the channel but not yet written to it.
  #full = false; // Whether a send left the wire full and the drain is still owed.
  #open = true;

  constructor(process: IpcChannel, options?: IpcWireOptions) {
    if (!process.connected || process.send === undefined) {
      throw new Error('no IPC channel');
    }
    this.#process = process;
    this.#highWaterMark = options?.highWaterMark ?? DEFAULT_HIGH_WATER_MARK;
    process.on('message', this.#onMessage);
    process.on('disconnect', this.#onDisconnect);
  }

  get writable(): boolean {
    return this.#open && this.#unsent < this.#highWaterMark;
  }

  send(frame: Uint8Array<ArrayBuffer>): void {
    if (!this.#open) {
      return;
    }
    const bytes = frame.byteLength;
    this.#unsent += bytes;
    this.#process.send?.(frame, (error) => this.#sent(bytes, error));
    if (!this.writable) {
      this.#full = true;
    }
  }

  close(): void {
    this.#end();
  }

  #sent(bytes: number, error: Error | null): void {
    if (!this.#open) {
      return;
    }
    if (error !== null) {
      this.#end(error.message);
      return;
    }
    this.#unsent -= bytes;
    if (this.#full && this.#unsent <= Math.floor(this.#highWaterMark / 2)) {
      this.#full = false;
      this.onDrain?.();
    }
  }

  #end(reason?: string): void {
    if (!this.#open) {
      return;
    }
    this.#open = false;
    if (this.#process.connected) {
      this.#process.disconnect?.();
      // TODO: Remove once Node fixes disconnecting mid-message.
      this.#process.emit('message', undefined);
    }
    // TODO: Drop the microtask once Node no longer throws when a message it read has no listener.
    queueMicrotask(() => {
      this.#process.off('message', this.#onMessage);
      this.#process.off('disconnect', this.#onDisconnect);
    });
    this.onClosed?.(reason);
  }

  readonly #onMessage = (message: unknown): void => {
    if (!this.#open) {
      return;
    }
    if (!(message instanceof Uint8Array)) {
      // Invalid protocol detected or a channel that uses the `json` serialization.
      this.#end('binary messages only');
      return;
    }
    if (equals(message, PING)) {
      this.send(PONG);
    } else if (!equals(message, PONG)) {
      this.onFrame?.(message);
    }
  };

  readonly #onDisconnect = (): void => {
    this.#end();
  };
}
