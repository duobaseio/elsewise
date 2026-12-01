/**
 * A file's content.
 */
export type FileContent =
  | { readonly type: 'text'; readonly content: string }
  | { readonly type: 'binary'; readonly content: Uint8Array };
