/**
 * Returns the text that `value` encodes. Returns undefined if it encodes anything else.
 */
export function decodeText(value: string): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Uint8Array.fromBase64(value));
  } catch {
    return undefined;
  }
}
