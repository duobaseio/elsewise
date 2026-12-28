import { describe, expect, test } from 'vitest';
import { isEqual } from './equal';

class Point {
  x: number;

  constructor(x: number) {
    this.x = x;
  }
}

const POINT = new Point(1);

class Range {
  from: number;
  #to: number;

  constructor(from: number, to: number) {
    this.from = from;
    this.#to = to;
  }

  equals(other: Range): boolean {
    return this.from === other.from && this.#to === other.#to;
  }
}

describe('isEqual', () => {
  test.each<[string, unknown, unknown]>([
    ['same primitive', 1, 1],
    ['NaN', Number.NaN, Number.NaN],
    ['undefined', undefined, undefined],
    ['null', null, null],
    ['objects in other key order', { a: 1, b: 'x' }, { b: 'x', a: 1 }],
    ['nested objects', { a: { b: [1, { c: 2 }] } }, { a: { b: [1, { c: 2 }] } }],
    [
      'null-prototype objects',
      Object.assign(Object.create(null), { a: 1 }),
      Object.assign(Object.create(null), { a: 1 }),
    ],
    ['same class instance', POINT, POINT],
    ['class instances with equals', new Range(1, 2), new Range(1, 2)],
    ['arrays', [1, [2, 3]], [1, [2, 3]]],
    ['dates', new Date(5), new Date(5)],
    ['regular expressions', /a/gi, /a/gi],
    ['typed arrays', new Uint8Array([1, 2]), new Uint8Array([1, 2])],
    ['wide typed arrays', new Uint16Array([1, 2]), new Uint16Array([1, 2])],
    ['array buffers', new Uint8Array([1, 2]).buffer, new Uint8Array([1, 2]).buffer],
    ['data views', new DataView(new Uint8Array([1, 2]).buffer), new DataView(new Uint8Array([1, 2]).buffer)],
    ['sets in other order', new Set([1, 2]), new Set([2, 1])],
    ['sets of objects', new Set([{ a: 1 }]), new Set([{ a: 1 }])],
    ['maps', new Map([['a', { b: 1 }]]), new Map([['a', { b: 1 }]])],
    ['maps with object keys', new Map([[{ a: 1 }, 1]]), new Map([[{ a: 1 }, 1]])],
  ])('equates %s', (_, a, b) => {
    expect(isEqual(a, b)).toBe(true);
  });

  test.each<[string, unknown, unknown]>([
    ['other primitive', 1, 2],
    ['null and undefined', null, undefined],
    ['zero and false', 0, false],
    ['object and null', {}, null],
    ['other value', { a: 1 }, { a: 2 }],
    ['extra key', { a: 1 }, { a: 1, b: 2 }],
    ['undefined key and missing key', { a: 1, b: undefined }, { a: 1 }],
    ['object and array', {}, []],
    ['other constructor', new Point(1), { x: 1 }],
    ['class instances without equals', new Point(1), new Point(1)],
    ['class instances with unequal equals', new Range(1, 2), new Range(1, 3)],
    ['plain objects with equals', { a: 1, equals: () => true }, { a: 2, equals: () => true }],
    ['errors', new Error('a'), new Error('a')],
    ['other length', [1, 2], [1, 2, 3]],
    ['other order', [1, 2], [2, 1]],
    ['other date', new Date(5), new Date(6)],
    ['other flags', /a/g, /a/i],
    ['other bytes', new Uint8Array([1, 2]), new Uint8Array([1, 3])],
    ['other typed array', new Uint8Array([1, 2]), new Int8Array([1, 2])],
    ['other data view', new DataView(new Uint8Array([1]).buffer), new DataView(new Uint8Array([2]).buffer)],
    ['other member', new Set([1, 2]), new Set([1, 3])],
    ['other object member', new Set([{ a: 1 }]), new Set([{ a: 2 }])],
    ['other map value', new Map([['a', 1]]), new Map([['a', 2]])],
    ['other map key with undefined values', new Map([['a', undefined]]), new Map([['b', undefined]])],
    ['functions', () => 1, () => 1],
  ])('distinguishes %s', (_, a, b) => {
    expect(isEqual(a, b)).toBe(false);
    expect(isEqual(b, a)).toBe(false);
  });
});
