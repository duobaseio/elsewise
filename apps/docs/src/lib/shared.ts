import { createGetUrl } from 'fumadocs-core/source';

export const appName = 'Elsewise';
export const appDescription = 'A modular and bloat-free agentic development environment.';
export const docsRoute = '/';
export const docsImageRoute = '/og/docs';

export const gitConfig = {
  user: 'duobaseio',
  repo: 'elsewise',
  branch: 'main',
};

export function markdownUrl(url: string) {
  return url === '/' ? '/index.md' : `${url.replace(/\/$/, '')}.md`;
}

const getImageUrl = createGetUrl(docsImageRoute);

export function getPageImageUrl(page: { slugs: string[]; locale?: string }) {
  const segments = [...page.slugs, 'image.webp'];

  return { segments, url: getImageUrl(segments, page.locale) };
}
