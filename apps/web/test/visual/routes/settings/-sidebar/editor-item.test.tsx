import {
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
} from '@elsewise/components/components/sidebar';
import { expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { EditorItem } from '@/routes/settings/-sidebar/editor-item';
import { DEFAULT_PANELS } from '@/settings/default-panels';
import { mount } from '../../../../settings-sidebar';
import { THEMES } from '../../../../sheet';

test.each(THEMES)('editor item languages (%s)', async (theme) => {
  await mount(
    theme,
    <SidebarContent>
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            <EditorItem panel={DEFAULT_PANELS.editor} />
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>,
    { height: 180, languages: { JavaScript: {}, Markdown: {}, Rust: {} } },
  );
  await userEvent.click(
    page.elementLocator(page.getByRole('treeitem', { name: 'Editor' }).element().nextElementSibling as HTMLElement),
  );
  await expect.element(page.getByRole('treeitem', { name: 'Rust' })).toBeVisible();
  await expect.element(page.getByRole('combobox', { name: 'Add language' })).toBeVisible();
  await userEvent.hover(page.getByTestId('sheet'), { position: { x: 128, y: 175 } });

  await expect(page.getByTestId('sheet')).toMatchScreenshot(`editor-item-languages-${theme}`);
});
