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
 * A file's content.
 */
export type FileContent =
  | { readonly type: 'text'; readonly content: string }
  | { readonly type: 'binary'; readonly content: Uint8Array };

/**
 * Returns `value` without the keys whose value is `undefined`.
 *
 * A settings schema leaves an invalid optional value behind as such a key, which would override the inherited value
 * when spread.
 */
export function defined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}
