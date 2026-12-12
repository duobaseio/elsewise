import { Channel, type Wire } from '@elsewise/transport';

/**
 * Returns two channels connected to each other in this process.
 */
export function channelPair(): [Channel, Channel] {
  const a = new MemoryWire();
  const b = new MemoryWire();
  a.peer = b;
  b.peer = a;
  return [new Channel(a), new Channel(b, { parity: 'even' })];
}

class MemoryWire implements Wire {
  readonly writable = true;
  onFrame: ((frame: Uint8Array) => void) | null = null;
  onDrain: (() => void) | null = null;
  onClosed: ((reason?: string) => void) | null = null;
  peer!: MemoryWire;
  #open = true;

  send(frame: Uint8Array): void {
    if (this.#open) {
      queueMicrotask(() => this.peer.onFrame?.(frame));
    }
  }

  close(): void {
    if (!this.#open) {
      return;
    }

    this.#open = false;
    this.peer.#open = false;
    this.onClosed?.();
    queueMicrotask(() => this.peer.onClosed?.());
  }
}
