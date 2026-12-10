import fs from 'node:fs';

/**
 * Saves the OpenAPI document of the service at the origin given as the first argument (or the hosted endpoint by
 * default).
 */

const origin = process.argv[2] ?? 'https://api.elsewise.dev';
const response = await fetch(new URL('/openapi.json', origin));
if (!response.ok) {
  throw new Error(`${origin} answered ${response.status}.`);
}
const document: unknown = await response.json();
fs.writeFileSync(new URL('../openapi.json', import.meta.url), `${JSON.stringify(document, null, 2)}\n`);
