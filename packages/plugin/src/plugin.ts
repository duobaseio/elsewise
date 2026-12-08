import type { PluginId } from './manifest';

/**
 * A type whose properties are readonly at every depth.
 */
export type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

/**
 * A value that JSON can hold.
 */
export type Json = string | number | boolean | null | readonly Json[] | { readonly [key: string]: Json };

/**
 * Restricts a parameter to values that JSON can hold. A parameter typed `T & JsonSerializable<T>` refuses a value that
 * contains a function, a bigint, a symbol or `undefined`.
 */
export type JsonSerializable<T> = T extends string | number | boolean | null
  ? T
  : T extends readonly (infer U)[]
    ? readonly JsonSerializable<U>[]
    : T extends object
      ? T extends (...args: never[]) => unknown
        ? never
        : { [K in keyof T]: JsonSerializable<T[K]> }
      : never;

/**
 * The plugin's information which is passed to a plugin main module's default export function.
 */
export interface PluginInfo {
  /**
   * The plugin's id.
   */
  readonly id: PluginId;
}

/**
 * A function that releases a resource when called.
 *
 * Elsewise waits for it if it returns a promise.
 */
export type Disposable = () => void | Promise<void>;

/**
 * A lifetime that disposables are bound to.
 */
export interface Scope {
  /**
   * The id of the plugin the scope belongs to.
   */
  readonly id: string;

  /**
   * Whether the scope is disposed.
   */
  readonly disposed: boolean;

  /**
   * Adds a disposable that is disposed with the scope, in reverse order of adding.
   *
   * It is immediately disposed if this scope is already disposed.
   */
  add(disposable: Disposable): void;

  /**
   * Returns a scope that is disposed with this scope.
   */
  child(): CustomScope;
}

/**
 * A scope that a plugin creates and can dispose.
 */
export interface CustomScope extends Scope {
  /**
   * Disposes the scope. Disposing it again does nothing.
   */
  dispose(): Promise<void>;
}

/**
 * Returns `value` without the keys whose value is `undefined`.
 *
 * A settings schema leaves an invalid optional value behind as such a key, which would override the inherited value
 * when spread.
 */
export function defined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}
