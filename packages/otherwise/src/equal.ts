// Ported from dequal 2.0.3, https://github.com/lukeed/dequal.
//
// The MIT License (MIT)
//
// Copyright (c) Luke Edwards <luke.edwards05@gmail.com> (lukeed.com)
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
// THE SOFTWARE.

type TypedArray =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | Float32Array
  | Float64Array
  | BigInt64Array
  | BigUint64Array;

/**
 * A class whose instances say when another is equal. {@link isEqual} calls `equals` with an instance of the same
 * class.
 */
export interface Equatable {
  equals(other: this): boolean;
}

/**
 * Returns whether `a` and `b` are deeply equal.
 *
 * Plain objects are equal when they have equal own properties. Arrays, typed arrays, array buffers, data views, dates,
 * regular expressions, maps and sets are compared by what they hold. Two `NaN`s are equal.
 *
 * An instance of any other class is equal to another of its class if its {@link Equatable.equals} returns `true`, and
 * only to itself if it has none.
 */
export function isEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }

  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || a.constructor !== b.constructor) {
    return Number.isNaN(a) && Number.isNaN(b);
  }

  if (isEquatable(a) && isEquatable(b)) {
    return a.equals(b);
  }

  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }

  if (a instanceof RegExp && b instanceof RegExp) {
    return a.toString() === b.toString();
  }

  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => isEqual(item, b[index]));
  }

  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) {
      return false;
    }
    for (const member of a) {
      if (typeof member === 'object' && member !== null ? find(b, member) === undefined : !b.has(member)) {
        return false;
      }
    }
    return true;
  }

  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) {
      return false;
    }
    for (const [key, value] of a) {
      const other = typeof key === 'object' && key !== null ? find(b.keys(), key) : key;
      if (!b.has(other) || !isEqual(value, b.get(other))) {
        return false;
      }
    }
    return true;
  }

  if (a instanceof ArrayBuffer && b instanceof ArrayBuffer) {
    return isEqual(new Uint8Array(a), new Uint8Array(b));
  }

  if (a instanceof DataView && b instanceof DataView) {
    if (a.byteLength !== b.byteLength) {
      return false;
    }
    for (let index = 0; index < a.byteLength; index++) {
      if (a.getInt8(index) !== b.getInt8(index)) {
        return false;
      }
    }
    return true;
  }

  if (isTypedArray(a) && isTypedArray(b)) {
    if (a.length !== b.length) {
      return false;
    }
    for (let index = 0; index < a.length; index++) {
      if (a[index] !== b[index]) {
        return false;
      }
    }
    return true;
  }

  if (!isPlain(a)) {
    return false;
  }

  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && isEqual(Reflect.get(a, key), Reflect.get(b, key)))
  );
}

function find(values: Iterable<unknown>, target: object): unknown {
  for (const value of values) {
    if (isEqual(value, target)) {
      return value;
    }
  }
  return undefined;
}

function isPlain(value: object): boolean {
  return value.constructor === Object || value.constructor === undefined;
}

function isEquatable(value: object): value is Equatable {
  return !isPlain(value) && 'equals' in value && typeof value.equals === 'function';
}

function isTypedArray(value: object): value is TypedArray {
  return ArrayBuffer.isView(value) && !(value instanceof DataView);
}
