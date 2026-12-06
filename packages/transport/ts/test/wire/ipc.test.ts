import { type ChildProcess, fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'vitest';
import { type IpcChannel, IpcWire } from '../../src';
import { PING, PONG } from '../../src/wire/heartbeat';

const CHILD = fileURLToPath(new URL('./ipc-child.mjs', import.meta.url));

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/**
 * Represents a fake end of an IPC channel.
 */
class FakeProcess implements IpcChannel {
  connected = true;
  sent: Uint8Array[] = [];
  #callbacks: ((error: Error | null) => void)[] = [];
  #listeners = new Map<string, Set<(message: unknown) => void>>();

  send(message: Uint8Array, callback: (error: Error | null) => void): boolean {
    this.sent.push(message);
    this.#callbacks.push(callback);
    return true;
  }

  disconnect(): void {
    this.connected = false;
  }

  on(type: string, listener: (message: unknown) => void): void {
    this.#listeners.set(type, new Set([...(this.#listeners.get(type) ?? []), listener]));
  }

  off(type: string, listener: (message: unknown) => void): void {
    this.#listeners.get(type)?.delete(listener);
  }

  listeners(type: string): number {
    return this.#listeners.get(type)?.size ?? 0;
  }

  emit(type: string, message?: unknown): void {
    for (const listener of this.#listeners.get(type) ?? []) {
      listener(message);
    }
  }

  flush(count = this.#callbacks.length, error: Error | null = null): void {
    for (const callback of this.#callbacks.splice(0, count)) {
      callback(error);
    }
  }
}

const children: ChildProcess[] = [];

afterEach(() => {
  for (const child of children.splice(0)) {
    child.kill('SIGKILL');
  }
});

function spawn(serialization: 'advanced' | 'json' = 'advanced'): ChildProcess {
  const child = fork(CHILD, { serialization });
  children.push(child);
  return child;
}

describe('ipc wire', () => {
  describe('forked process', () => {
    test('frames reach the peer and come back', async () => {
      const wire = new IpcWire(spawn());
      const frames: Uint8Array[] = [];
      const done = deferred<void>();
      wire.onFrame = (frame) => {
        frames.push(frame);
        if (frames.length === 2) {
          done.resolve();
        }
      };
      const large = new Uint8Array(4 * 1024 * 1024).fill(7);
      wire.send(new Uint8Array([9, 1, 2, 3, 9]).slice(1, 4));
      wire.send(large);
      await done.promise;
      expect(Array.from(frames[0] ?? [])).toEqual([1, 2, 3]);
      expect(frames[1]).toEqual(large);
    });

    test('fills past the mark and drains once the channel has written', async () => {
      const wire = new IpcWire(spawn(), { highWaterMark: 1024 });
      const drained = deferred<void>();
      wire.onDrain = () => drained.resolve();
      wire.send(new Uint8Array(4096));
      expect(wire.writable).toBe(false);
      await drained.promise;
      expect(wire.writable).toBe(true);
    });

    test('closing disconnects the peer', async () => {
      const child = spawn();
      const wire = new IpcWire(child);
      let closed = 0;
      wire.onClosed = () => {
        closed += 1;
      };
      const exited = once(child, 'exit');
      wire.close();
      wire.close();
      expect(closed).toBe(1);
      expect(child.connected).toBe(false);
      expect((await exited)[0]).toBe(0);
    });

    test('closing on a frame drops the frames read behind it', async () => {
      const child = spawn();
      const wire = new IpcWire(child);
      let frames = 0;
      wire.onFrame = () => {
        frames += 1;
        wire.close();
      };
      const exited = once(child, 'exit');
      for (let i = 0; i < 16; i++) {
        wire.send(new Uint8Array([i]));
      }
      await exited;
      expect(frames).toBe(1);
    });

    test('closing while the peer is sending a frame disconnects it', async () => {
      const codes = Array.from({ length: 8 }, async () => {
        const child = spawn();
        const wire = new IpcWire(child);
        wire.onFrame = () => wire.close();
        const exited = once(child, 'exit');
        for (let i = 0; i < 32; i++) {
          wire.send(new Uint8Array(200_000));
        }
        return (await exited)[0];
      });
      expect(await Promise.all(codes)).toEqual(Array(8).fill(0));
    });

    test('closes when the peer exits', async () => {
      const child = spawn();
      const wire = new IpcWire(child);
      const closed = deferred<string | undefined>();
      wire.onClosed = (reason) => closed.resolve(reason);
      child.kill('SIGKILL');
      expect(await closed.promise).toBeUndefined();
      expect(wire.writable).toBe(false);
    });

    test('a channel with the json serialization closes the wire', async () => {
      const wire = new IpcWire(spawn('json'));
      const closed = deferred<string | undefined>();
      wire.onClosed = (reason) => closed.resolve(reason);
      wire.send(new Uint8Array([1, 2, 3]));
      expect(await closed.promise).toBe('binary messages only');
    });

    test('rejects a process whose channel is closed', () => {
      const child = spawn();
      child.disconnect();
      expect(() => new IpcWire(child)).toThrow('no IPC channel');
    });
  });

  describe('fake process', () => {
    test('answers a ping and ignores pong', () => {
      const fake = new FakeProcess();
      const wire = new IpcWire(fake);
      const frames: Uint8Array[] = [];
      wire.onFrame = (frame) => frames.push(frame);
      fake.emit('message', PING);
      fake.emit('message', PONG);
      fake.emit('message', new Uint8Array([1, 2, 3]));
      expect(fake.sent).toEqual([PONG]);
      expect(frames.map((frame) => Array.from(frame))).toEqual([[1, 2, 3]]);
    });

    test('reports the drain once at half the mark', () => {
      const fake = new FakeProcess();
      const wire = new IpcWire(fake, { highWaterMark: 100 });
      let drained = 0;
      wire.onDrain = () => {
        drained += 1;
      };
      wire.send(new Uint8Array(40));
      expect(wire.writable).toBe(true);
      wire.send(new Uint8Array(40));
      wire.send(new Uint8Array(40));
      expect(wire.writable).toBe(false);
      fake.flush(1);
      expect(wire.writable).toBe(true);
      expect(drained).toBe(0); // 80 unsent, above half the mark.
      fake.flush(1);
      expect(drained).toBe(1);
      fake.flush();
      expect(drained).toBe(1);
    });

    test('a send that never filled the wire reports no drain', () => {
      const fake = new FakeProcess();
      const wire = new IpcWire(fake, { highWaterMark: 100 });
      let drained = 0;
      wire.onDrain = () => {
        drained += 1;
      };
      wire.send(new Uint8Array(40));
      fake.flush();
      expect(drained).toBe(0);
    });

    test('a failed send closes the wire with its reason', () => {
      const fake = new FakeProcess();
      const wire = new IpcWire(fake);
      const reasons: (string | undefined)[] = [];
      wire.onClosed = (reason) => reasons.push(reason);
      wire.send(new Uint8Array([1]));
      wire.send(new Uint8Array([2]));
      fake.flush(undefined, new Error('write EPIPE'));
      expect(reasons).toEqual(['write EPIPE']);
      expect(fake.connected).toBe(false);
    });

    test('a closed wire neither sends, drains nor listens', async () => {
      const fake = new FakeProcess();
      const wire = new IpcWire(fake, { highWaterMark: 1 });
      let drained = 0;
      wire.onDrain = () => {
        drained += 1;
      };
      wire.send(new Uint8Array([1]));
      wire.close();
      wire.send(new Uint8Array([2]));
      fake.flush();
      expect(fake.sent).toHaveLength(1);
      expect(drained).toBe(0);
      await Promise.resolve();
      expect(fake.listeners('message') + fake.listeners('disconnect')).toBe(0);
    });
  });
});
