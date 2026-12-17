import { redirect } from '@tanstack/react-router';
import { createCsrfMiddleware, createMiddleware, createStart } from '@tanstack/react-start';
import { isMarkdownPreferred } from 'fumadocs-core/negotiation';
import { docsImageRoute, markdownUrl } from '@/lib/shared';

const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn',
});

const llmMiddleware = createMiddleware().server(({ next, request }) => {
  const url = new URL(request.url);

  const isPage = !url.pathname.startsWith('/api/') && !url.pathname.startsWith(docsImageRoute);

  // files like `/page.md` are served by their routes
  if (isPage && !/\.(md|txt)$/.test(url.pathname) && isMarkdownPreferred(request)) {
    url.pathname = markdownUrl(url.pathname);

    // this URL has two representations, selected by `Accept`
    throw redirect({ href: url.href, headers: { Vary: 'Accept' } });
  }

  return next();
});

export const startInstance = createStart(() => {
  return {
    requestMiddleware: [csrfMiddleware, llmMiddleware],
  };
});
