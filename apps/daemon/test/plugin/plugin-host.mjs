import { register } from 'tsx/esm/api';

register();
await import(new URL('../../src/plugin/plugin-host.ts', import.meta.url).href);
