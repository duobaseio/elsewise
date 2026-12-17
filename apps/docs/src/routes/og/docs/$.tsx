import { createFileRoute } from '@tanstack/react-router';
import { generateOGImage } from 'fumadocs-ui/og/takumi';
import { appName } from '@/lib/shared';
import { source } from '@/lib/source';

export const Route = createFileRoute('/og/docs/$')({
  server: {
    handlers: {
      GET: ({ params }) => {
        const slugs = (params._splat?.split('/') ?? []).filter((v) => v.length > 0).slice(0, -1);
        const page = source.getPage(slugs);
        if (!page) {
          return new Response(undefined, { status: 404 });
        }

        return generateOGImage({
          title: page.data.title,
          description: page.data.description,
          site: appName,
          icon: <Glyph />,
          primaryColor: '#3a4350',
          primaryTextColor: '#e9e4d8',
          format: 'webp',
        });
      },
    },
  },
});

function Glyph() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="12 12 40 40" fill="#e9e4d8">
      <title>Elsewise</title>
      <path d="M39.3019 17.754C46.0072 20.2669 50.7803 26.7339 50.7804 34.3165C50.7804 44.0825 42.8637 52 33.0978 52.0001C24.1557 52.0001 16.7647 45.3622 15.5812 36.7452C18.3209 40.7985 22.9593 43.463 28.2199 43.463C36.6386 43.4628 43.4628 36.6385 43.463 28.2198C43.463 24.1673 41.8812 20.4845 39.3019 17.754Z" />
      <path d="M31.4229 14.8139C37.4887 16.258 42 21.7114 42.0001 28.2192C42.0001 35.8299 35.8304 41.9994 28.2198 41.9995C20.7724 41.9995 14.7064 36.0922 14.4493 28.7075C16.4615 31.0217 19.424 32.4877 22.7315 32.4878C28.7931 32.4878 33.707 27.5738 33.7071 21.5122C33.7071 18.9895 32.8536 16.6676 31.4229 14.8139Z" />
      <circle cx="22.7318" cy="21.5121" r="9.51219" />
    </svg>
  );
}
