import {
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
} from '@elsewise/components/components/sidebar';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Item } from '@/routes/settings/-sidebar/item';
import { linkTo } from '@/settings/default-panels';
import { mount, WORDS } from '../../../../settings-sidebar';
import { THEMES } from '../../../../sheet';

test.each(THEMES)('item entries (%s)', async (theme) => {
  const [words, spelling] = WORDS;
  await mount(
    theme,
    <SidebarContent>
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            <Item
              label={words.label}
              link={linkTo(words)}
              entries={[{ key: spelling.id, label: spelling.label, link: linkTo(spelling) }]}
            />
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>,
    { height: 100 },
  );
  await userEvent.click(
    page.elementLocator(page.getByRole('treeitem', { name: 'Words' }).element().nextElementSibling as HTMLElement),
  );
  await expect.element(page.getByRole('treeitem', { name: 'Spelling' })).toBeVisible();
  await userEvent.hover(page.getByTestId('sheet'), { position: { x: 128, y: 95 } });

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`item-entries-${theme}`);
});
