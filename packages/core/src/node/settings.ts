import fs from 'node:fs';
import type * as z from 'zod';

/**
 * Returns the settings in `file` as `schema` reads them, or `defaults` if it refuses them.
 *
 * A missing file reads as `{}`, and so does one that cannot be read or parsed, after logging why.
 */
export function loadSettings<T>(file: string, schema: z.ZodType<T>, defaults: T): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error(`settings: ${file} is unreadable, starting from defaults`, error);
    }
    parsed = {};
  }

  return schema.safeParse(parsed).data ?? defaults;
}
