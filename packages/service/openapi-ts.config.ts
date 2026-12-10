import { defineConfig } from '@hey-api/openapi-ts';

export default defineConfig({
  input: './openapi.json',
  output: { path: './src/gen' },
  parser: {
    patch: {
      operations: (_method, _path, operation) => {
        const [tag] = operation.tags ?? [];
        if (tag && operation.operationId) {
          operation.operationId = `${tag}_${operation.operationId}`;
        }
      },
    },
  },
  plugins: [
    '@hey-api/client-fetch',
    '@hey-api/typescript',
    'zod',
    { name: '@hey-api/sdk', validator: true },
    '@tanstack/react-query',
  ],
});
