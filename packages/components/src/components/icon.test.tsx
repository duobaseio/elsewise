import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Icon, IconProvider, iconUrl } from './icon';

function Custom(props: ComponentProps<'svg'>) {
  return <svg data-custom="" {...props} />;
}

test('draws the default without a provider', () => {
  const markup = renderToStaticMarkup(<Icon name="check" className="size-4" />);

  expect(markup).toMatch(/^<svg/);
  expect(markup).toContain('class="size-4"');
  expect(markup).not.toContain('data-custom');
});

test('draws the provider’s icon and passes props through', () => {
  const markup = renderToStaticMarkup(
    <IconProvider icons={{ check: Custom }}>
      <Icon name="check" className="size-4" />
    </IconProvider>,
  );

  expect(markup).toBe('<svg data-custom="" class="size-4"></svg>');
});

test('falls back to the default for a role the provider leaves out', () => {
  const markup = renderToStaticMarkup(
    <IconProvider icons={{ check: Custom }}>
      <Icon name="close" />
    </IconProvider>,
  );

  expect(markup).not.toContain('data-custom');
});

test('an undefined override keeps the default', () => {
  const markup = renderToStaticMarkup(
    <IconProvider icons={{ check: undefined }}>
      <Icon name="check" />
    </IconProvider>,
  );

  expect(markup).toBe(renderToStaticMarkup(<Icon name="check" />));
});

test('masks a themed icon and passes props through', () => {
  const markup = renderToStaticMarkup(
    <IconProvider icons={{ check: 'data:image/svg+xml,%3Csvg%2F%3E' }}>
      <Icon name="check" className="size-4" style={{ opacity: 0.5 }} />
    </IconProvider>,
  );

  expect(markup).toMatch(/^<svg/);
  expect(markup).toContain('class="size-4"');
  expect(markup).toContain('background-color:currentColor');
  expect(markup).toContain('data:image/svg+xml,%3Csvg%2F%3E');
  expect(markup).toContain('opacity:0.5');
});

test('iconUrl returns a themed icon as is', () => {
  expect(iconUrl('data:image/svg+xml,%3Csvg%2F%3E')).toBe('data:image/svg+xml,%3Csvg%2F%3E');
});
