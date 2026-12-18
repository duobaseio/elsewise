import { expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { forcePseudoStates } from '../../../test/sheet';
import { settleTree } from '../../../test/tree-harness';
import { DEFAULT_FILE_ICONS, FileIconProvider, type FileIcons } from '../file-icon';
import { FileTree, type FileTreeGitStatus, type FileTreeModel, type FileTreeOptions, useFileTree } from '../file-tree';
import { IconProvider, type Icons } from '../icon';
import { TooltipProvider } from '../tooltip';

const PATHS = [
  'daemon/',
  'daemon/src/',
  'daemon/src/main.rs',
  'daemon/src/conflict.rs',
  'daemon/sibling.rs',
  'daemon/Cargo.toml',
  'README.md',
  'vendor/',
  'vendor/lib.rs',
] as const;

const GIT_STATUS: readonly FileTreeGitStatus[] = [
  { path: 'daemon/src/main.rs', status: 'modified' },
  { path: 'daemon/src/conflict.rs', status: 'conflict' },
  { path: 'daemon/Cargo.toml', status: 'added' },
  { path: 'daemon/sibling.rs', status: 'untracked' },
  { path: 'vendor/', status: 'ignored' },
];

const CLOSED = 'data:image/svg+xml,%3Csvg%20id%3D%22closed%22%2F%3E';
const OPEN = 'data:image/svg+xml,%3Csvg%20id%3D%22open%22%2F%3E';
const FOLDERS: FileIcons = {
  ...DEFAULT_FILE_ICONS,
  folder: { kind: 'image', src: CLOSED },
  folderOpen: { kind: 'image', src: OPEN },
};

const ROWS = 8;
const ICON_LANE = 16;
const ROW_GAP = 6;

async function mount(
  options: Partial<FileTreeOptions> = {},
  gitStatusBadges?: boolean,
  indentGuides?: boolean,
  cutPaths?: readonly string[],
  tooltip?: (path: string) => string | null,
) {
  const model: { current: FileTreeModel | null } = { current: null };
  const harness = (paths?: readonly string[]) => (
    <div className="h-64 w-72">
      <Harness
        model={model}
        options={options}
        gitStatusBadges={gitStatusBadges}
        indentGuides={indentGuides}
        cutPaths={paths}
        tooltip={tooltip}
      />
    </div>
  );

  const screen = await render(harness(cutPaths));
  await settleTree(ROWS);
  const shadowRoot = document.querySelector('file-tree-container')?.shadowRoot;
  if (shadowRoot == null) {
    throw new Error('no shadow root');
  }
  const cut = (paths?: readonly string[]) => screen.rerender(harness(paths));
  return { model, shadowRoot, cut };
}

function Harness({
  model,
  options,
  gitStatusBadges,
  indentGuides,
  cutPaths,
  tooltip,
}: {
  model: { current: FileTreeModel | null };
  options: Partial<FileTreeOptions>;
  gitStatusBadges?: boolean;
  indentGuides?: boolean;
  cutPaths?: readonly string[];
  tooltip?: (path: string) => string | null;
}) {
  model.current = useFileTree({
    initialExpandedPaths: ['daemon/', 'daemon/src/'],
    initialGitStatus: GIT_STATUS,
    initialPaths: PATHS,
    ...options,
  });
  return (
    <TooltipProvider descriptionDelay={100}>
      <FileTree
        aria-label="Geometry"
        cutPaths={cutPaths}
        gitStatusBadges={gitStatusBadges}
        indentGuides={indentGuides}
        model={model.current}
        tooltip={tooltip}
      />
    </TooltipProvider>
  );
}

function DropTree() {
  return <FileTree aria-label="Drop" dropTarget="" model={useFileTree({ initialPaths: PATHS })} />;
}

function FlatTree() {
  const model = useFileTree({ initialPaths: ['a.rs', 'b.rs'] });
  return <FileTree aria-label="Flat" model={model} />;
}

function OverridesTree() {
  const model = useFileTree({ initialExpandedPaths: ['daemon/', 'daemon/src/'], initialPaths: PATHS });
  return <FileTree aria-label="Overrides" model={model} />;
}

function isExpanded(model: FileTreeModel | null, path: string): boolean {
  const item = model?.getItem(path);
  return item != null && 'isExpanded' in item && item.isExpanded();
}

function row(shadowRoot: ShadowRoot, path: string): HTMLElement {
  const element = shadowRoot.querySelector<HTMLElement>(`[data-item-path="${path}"]`);
  if (element == null) {
    throw new Error(`no row for ${path}`);
  }
  return element;
}

function drag(type: 'dragstart' | 'dragover' | 'drop', element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  dragAt(type, element, rect.left + 40, rect.top + rect.height / 2);
}

function dragAt(type: 'dragstart' | 'dragover' | 'drop', element: Element, clientX: number, clientY: number) {
  element.dispatchEvent(
    new DragEvent(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      dataTransfer: new DataTransfer(),
      clientX,
      clientY,
    }),
  );
}

function dragOntoEmptySpace(type: 'dragover' | 'drop', shadowRoot: ShadowRoot) {
  const { left, bottom } = shadowRoot.host.getBoundingClientRect();
  const element = shadowRoot.elementFromPoint(left + 40, bottom - 8);
  if (element == null || element.closest('[data-type="item"]') != null) {
    throw new Error('no empty space');
  }
  dragAt(type, element, left + 40, bottom - 8);
}

function section(shadowRoot: ShadowRoot, path: string, name: string): HTMLElement {
  const element = row(shadowRoot, path).querySelector<HTMLElement>(`[data-item-section="${name}"]`);
  if (element == null) {
    throw new Error(`no ${name} section for ${path}`);
  }
  return element;
}

function iconLane(shadowRoot: ShadowRoot, path: string): DOMRect {
  return section(shadowRoot, path, 'icon').getBoundingClientRect();
}

function token(name: string): string {
  const host = document.querySelector<HTMLElement>('file-tree-container');
  if (host == null) {
    throw new Error('no host');
  }
  return getComputedStyle(host).getPropertyValue(name).trim();
}

function rgb(hex: string): string {
  const [, r, g, b] = /^#(\w{2})(\w{2})(\w{2})$/.exec(hex) ?? [];
  if (b === undefined) {
    throw new Error(`not a hex colour: ${hex}`);
  }
  return `rgb(${Number.parseInt(r, 16)}, ${Number.parseInt(g, 16)}, ${Number.parseInt(b, 16)})`;
}

function folderIconCentre(shadowRoot: ShadowRoot, path: string): number {
  return iconLane(shadowRoot, path).left + ICON_LANE + ROW_GAP + ICON_LANE / 2;
}

function fileIconCentre(shadowRoot: ShadowRoot, path: string): number {
  const lane = iconLane(shadowRoot, path);
  return lane.left + lane.width / 2;
}

function chevronCentre(shadowRoot: ShadowRoot, path: string): number {
  return iconLane(shadowRoot, path).left + ICON_LANE / 2;
}

test('rows are exactly 24px at compact density', async () => {
  const { shadowRoot } = await mount();
  expect(row(shadowRoot, 'README.md').getBoundingClientRect().height).toBe(24);
});

test('the row metrics behind every indent hold', async () => {
  const { shadowRoot } = await mount();
  expect(token('--trees-icon-width')).toBe(`${ICON_LANE}px`);
  expect(token('--trees-item-row-gap')).toBe(`${ROW_GAP}px`);
  expect(getComputedStyle(section(shadowRoot, 'README.md', 'content')).fontSize).toBe('13px');
});

test('every icon keeps the full lane, chevron included', async () => {
  const { shadowRoot } = await mount();
  const box = (path: string) => {
    const svg = section(shadowRoot, path, 'icon').querySelector('svg');
    if (svg == null) {
      throw new Error(`no icon svg for ${path}`);
    }
    return svg.getBoundingClientRect();
  };

  for (const path of ['daemon/', 'README.md']) {
    expect(box(path).width).toBe(ICON_LANE);
    expect(box(path).height).toBe(ICON_LANE);
  }
});

test("the chevron sits on the row's vertical centre", async () => {
  const { shadowRoot } = await mount();
  const chevron = section(shadowRoot, 'daemon/', 'icon').querySelector('svg')?.getBoundingClientRect();
  const line = row(shadowRoot, 'daemon/').getBoundingClientRect();
  if (chevron == null) {
    throw new Error('no chevron');
  }

  expect(chevron.top + chevron.height / 2).toBe(line.top + line.height / 2);
});

test('theme.css reaches the host, and density keeps the inline style to itself', async () => {
  await mount();
  const host = document.querySelector<HTMLElement>('file-tree-container');
  if (host == null) {
    throw new Error('no host');
  }

  expect(getComputedStyle(host).getPropertyValue('--trees-bg').trim()).toBe('#ffffff');

  expect(host.style.getPropertyValue('--trees-item-height')).toBe('24px');
});

test('drop target tints the tree', async () => {
  await render(<DropTree />);
  const host = document.querySelector<HTMLElement>('file-tree-container');
  if (host == null) {
    throw new Error('no host');
  }

  const tint = getComputedStyle(host, '::after');
  expect([tint.backgroundColor, tint.pointerEvents]).toEqual([
    getComputedStyle(host).getPropertyValue('--layer-selected').trim(),
    'none',
  ]);
  expect(getComputedStyle(host).getPropertyValue('--trees-bg').trim()).toBe('#ffffff');
});

test("a file's icon aligns with a sibling folder's icon", async () => {
  const { shadowRoot } = await mount();
  expect(fileIconCentre(shadowRoot, 'daemon/sibling.rs')).toBeCloseTo(folderIconCentre(shadowRoot, 'daemon/src/'), 1);
});

test('files without sibling folders start where chevron draws', async () => {
  await render(
    <div className="h-64 w-72">
      <FlatTree />
    </div>,
  );
  await settleTree(2);
  const shadowRoot = document.querySelector('file-tree-container')?.shadowRoot;
  if (shadowRoot == null) {
    throw new Error('no shadow root');
  }

  expect(getComputedStyle(section(shadowRoot, 'a.rs', 'icon')).marginLeft).toBe('3px');
});

test("a child's chevron aligns with its parent's folder icon", async () => {
  const { shadowRoot } = await mount();
  expect(chevronCentre(shadowRoot, 'daemon/src/')).toBeCloseTo(folderIconCentre(shadowRoot, 'daemon/'), 1);
});

test('a folder with no aria-expanded still renders the open icon', async () => {
  await render(
    <FileIconProvider icons={FOLDERS}>
      <OverridesTree />
    </FileIconProvider>,
  );
  await settleTree(ROWS);
  const shadowRoot = document.querySelector('file-tree-container')?.shadowRoot;
  if (shadowRoot == null) {
    throw new Error('no shadow root');
  }

  const folder = row(shadowRoot, 'daemon/');
  const lane = folder.querySelector('[data-item-section="icon"]');
  if (lane == null) {
    throw new Error('no icon lane');
  }

  const image = () => getComputedStyle(lane, '::after').backgroundImage;
  expect(image()).toBe(`url("${OPEN}")`);

  folder.setAttribute('aria-expanded', 'false');
  expect(image()).toBe(`url("${CLOSED}")`);

  folder.removeAttribute('aria-expanded');
  expect(image()).toBe(`url("${OPEN}")`);
});

test('git status colours the name, never the icon', async () => {
  const { shadowRoot } = await mount();
  expect(getComputedStyle(section(shadowRoot, 'daemon/src/main.rs', 'content')).color).toBe(
    rgb(token('--trees-status-modified')),
  );
  expect(getComputedStyle(section(shadowRoot, 'daemon/src/main.rs', 'icon')).color).toBe(
    rgb(token('--trees-fg-muted')),
  );
});

test('cut paths take disabled ink on the name only', async () => {
  const { shadowRoot } = await mount({}, undefined, undefined, ['daemon/src/main.rs', 'daemon/']);
  const disabled = rgb(token('--disabled'));

  expect(getComputedStyle(section(shadowRoot, 'daemon/src/main.rs', 'content')).color).toBe(disabled);
  expect(getComputedStyle(section(shadowRoot, 'daemon/', 'content')).color).toBe(disabled);
  expect(getComputedStyle(section(shadowRoot, 'daemon/src/main.rs', 'icon')).color).toBe(
    rgb(token('--trees-fg-muted')),
  );
  expect(getComputedStyle(section(shadowRoot, 'daemon/src/main.rs', 'git')).color).toBe(
    rgb(token('--trees-status-modified')),
  );
  expect(getComputedStyle(section(shadowRoot, 'daemon/src/', 'content')).color).not.toBe(disabled);
});

test('cleared cut paths restore names', async () => {
  const { shadowRoot, cut } = await mount({}, undefined, undefined, ['daemon/src/main.rs']);

  await cut(undefined);

  expect(getComputedStyle(section(shadowRoot, 'daemon/src/main.rs', 'content')).color).toBe(
    rgb(token('--trees-status-modified')),
  );
});

function arrows(shadowRoot: ShadowRoot) {
  return [...shadowRoot.querySelectorAll<HTMLElement>('[data-type="item"]')].flatMap((item) =>
    item.querySelector('[data-item-section="decoration"] use[href="#ew-symlink"]') === null
      ? []
      : [item.dataset.itemPath],
  );
}

test('symbolic links carry arrow', async () => {
  const { model, shadowRoot } = await mount();

  model.current?.setSymlinks(
    new Map([
      ['README.md', '/else/README.md'],
      ['vendor/', '/else/vendor'],
    ]),
  );

  await vi.waitFor(() => expect(arrows(shadowRoot)).toEqual(['vendor/', 'README.md']));
});

test('hovering arrow shows target in tooltip', async () => {
  const { model, shadowRoot } = await mount();
  model.current?.setSymlinks(new Map([['README.md', '/else/README.md']]));
  await vi.waitFor(() => expect(arrows(shadowRoot)).toHaveLength(1));
  const arrow = row(shadowRoot, 'README.md').querySelector('[data-item-section="decoration"] svg') as Element;

  await userEvent.hover(arrow);

  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe('/else/README.md'),
  );
  expect(arrow.closest('span')?.hasAttribute('title')).toBe(false);
  expect(getComputedStyle(document.querySelector('[data-slot="tooltip-content"]') as Element).whiteSpace).toBe(
    'nowrap',
  );

  await userEvent.hover(row(shadowRoot, 'vendor/'));

  await vi.waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull());
});

async function openTooltip(model: { current: FileTreeModel | null }, shadowRoot: ShadowRoot) {
  model.current?.setSymlinks(new Map([['README.md', '/else/README.md']]));
  await vi.waitFor(() => expect(arrows(shadowRoot)).toHaveLength(1));
  await userEvent.hover(row(shadowRoot, 'README.md').querySelector('[data-item-section="decoration"] svg') as Element);
  await vi.waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).not.toBeNull());
}

test('closes tooltip once symbolic links change', async () => {
  const { model, shadowRoot } = await mount();
  await openTooltip(model, shadowRoot);

  model.current?.setSymlinks(new Map());

  await vi.waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull());
});

test('closes tooltip once rows change', async () => {
  const { model, shadowRoot } = await mount();
  await openTooltip(model, shadowRoot);

  model.current?.add('added/');

  await vi.waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull());
});

test('closes tooltip on wheel', async () => {
  const { model, shadowRoot } = await mount();
  await openTooltip(model, shadowRoot);

  row(shadowRoot, 'README.md').dispatchEvent(new WheelEvent('wheel', { bubbles: true, composed: true, deltaY: 48 }));

  await vi.waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull());
});

test('closes tooltip on key press', async () => {
  const { model, shadowRoot } = await mount();
  await openTooltip(model, shadowRoot);

  row(shadowRoot, 'README.md').dispatchEvent(
    new KeyboardEvent('keydown', { bubbles: true, composed: true, key: 'ArrowDown' }),
  );

  await vi.waitFor(() => expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull());
});

test('hovering name of symbolic link shows no tooltip', async () => {
  const { model, shadowRoot } = await mount();
  model.current?.setSymlinks(new Map([['README.md', '/else/README.md']]));
  await vi.waitFor(() => expect(arrows(shadowRoot)).toHaveLength(1));

  await userEvent.hover(
    row(shadowRoot, 'README.md').querySelector('[data-item-section="content"] > :first-child') as Element,
  );
  await new Promise((resolve) => setTimeout(resolve, 500));

  expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
});

test('hovering row shows its tooltip', async () => {
  const { shadowRoot } = await mount({}, undefined, undefined, undefined, (path) => `/elsewise/${path}`);

  await userEvent.hover(row(shadowRoot, 'README.md'));

  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe('/elsewise/README.md'),
  );

  await userEvent.hover(row(shadowRoot, 'vendor/'));

  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe('/elsewise/vendor/'),
  );
});

test('hovering row without tooltip shows none', async () => {
  const { shadowRoot } = await mount({}, undefined, undefined, undefined, () => null);

  await userEvent.hover(row(shadowRoot, 'README.md'));
  await new Promise((resolve) => setTimeout(resolve, 500));

  expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
});

test('hovering arrow shows target over row tooltip', async () => {
  const { model, shadowRoot } = await mount({}, undefined, undefined, undefined, (path) => `/elsewise/${path}`);
  model.current?.setSymlinks(new Map([['README.md', '/else/README.md']]));
  await vi.waitFor(() => expect(arrows(shadowRoot)).toHaveLength(1));

  await userEvent.hover(row(shadowRoot, 'README.md').querySelector('[data-item-section="decoration"] svg') as Element);

  await vi.waitFor(() =>
    expect(document.querySelector('[data-slot="tooltip-content"]')?.textContent).toBe('/else/README.md'),
  );
});

test('hovering space beside arrow shows no tooltip', async () => {
  const { model, shadowRoot } = await mount();
  model.current?.setSymlinks(new Map([['README.md', '/else/README.md']]));
  await vi.waitFor(() => expect(arrows(shadowRoot)).toHaveLength(1));
  const lane = row(shadowRoot, 'README.md').querySelector('[data-item-section="decoration"]') as Element;
  expect(lane.getBoundingClientRect().width).toBeGreaterThan(40);

  await userEvent.hover(lane, { position: { x: 4, y: 12 } });
  await new Promise((resolve) => setTimeout(resolve, 500));

  expect(document.querySelector('[data-slot="tooltip-content"]')).toBeNull();
});

test('arrow follows moved symbolic link', async () => {
  const { model, shadowRoot } = await mount();
  model.current?.setSymlinks(new Map([['README.md', '/else/README.md']]));
  await vi.waitFor(() => expect(arrows(shadowRoot)).toEqual(['README.md']));

  model.current?.move('README.md', 'LINK.md');

  await vi.waitFor(() => expect(row(shadowRoot, 'LINK.md')).toBeDefined());
  expect(arrows(shadowRoot)).toEqual(['LINK.md']);
  expect(model.current?.symlinks()).toEqual(new Map([['LINK.md', '/else/README.md']]));
});

test('arrows follow symbolic links under moved folder', async () => {
  const { model, shadowRoot } = await mount();
  model.current?.setSymlinks(
    new Map([
      ['daemon/', '/else/daemon'],
      ['daemon/Cargo.toml', '/else/Cargo.toml'],
      ['README.md', '/else/README.md'],
    ]),
  );
  await vi.waitFor(() => expect(arrows(shadowRoot)).toHaveLength(3));

  model.current?.move('daemon/', 'moved/');

  await vi.waitFor(() => expect(row(shadowRoot, 'moved/')).toBeDefined());
  expect(model.current?.symlinks()).toEqual(
    new Map([
      ['moved/', '/else/daemon'],
      ['moved/Cargo.toml', '/else/Cargo.toml'],
      ['README.md', '/else/README.md'],
    ]),
  );
  expect(arrows(shadowRoot)).toContain('moved/');
});

test('symbolic links set again replace arrows', async () => {
  const { model, shadowRoot } = await mount();
  model.current?.setSymlinks(new Map([['README.md', '/else/README.md']]));
  await vi.waitFor(() => expect(arrows(shadowRoot)).toHaveLength(1));

  model.current?.setSymlinks(new Map([['daemon/sibling.rs', '/else/sibling.rs']]));

  await vi.waitFor(() => expect(arrows(shadowRoot)).toEqual(['daemon/sibling.rs']));
});

test('arrow sits between name and git badge', async () => {
  const { model, shadowRoot } = await mount();
  model.current?.setSymlinks(new Map([['daemon/Cargo.toml', '/else/Cargo.toml']]));
  await vi.waitFor(() => expect(arrows(shadowRoot)).toHaveLength(1));

  const item = row(shadowRoot, 'daemon/Cargo.toml');
  const name = item.querySelector('[data-item-section="content"] > :first-child')?.getBoundingClientRect();
  const arrow = item.querySelector('[data-item-section="decoration"] svg')?.getBoundingClientRect();
  const git = item.querySelector('[data-item-section="git"]')?.getBoundingClientRect();
  expect(arrow?.left).toBeGreaterThanOrEqual(name?.right ?? Number.NaN);
  expect(arrow?.right).toBeLessThanOrEqual(git?.left ?? Number.NaN);
});

test('arrow keeps muted ink beside coloured name', async () => {
  const { model, shadowRoot } = await mount();
  model.current?.setSymlinks(
    new Map([
      ['README.md', '/else/README.md'],
      ['daemon/Cargo.toml', '/else/Cargo.toml'],
    ]),
  );
  await vi.waitFor(() => expect(arrows(shadowRoot)).toHaveLength(2));

  const ink = (path: string, section: string) =>
    getComputedStyle(row(shadowRoot, path).querySelector(`[data-item-section="${section}"]`) as Element).color;
  expect(ink('daemon/Cargo.toml', 'decoration')).toBe(ink('README.md', 'decoration'));
  expect(ink('daemon/Cargo.toml', 'decoration')).toBe(ink('README.md', 'icon'));
  expect(ink('daemon/Cargo.toml', 'decoration')).not.toBe(ink('daemon/Cargo.toml', 'content'));
});

test('selection never colours the icon', async () => {
  const { shadowRoot } = await mount({ initialSelectedPaths: ['daemon/'] });
  expect(row(shadowRoot, 'daemon/').dataset.itemSelected).toBe('true');
  expect(getComputedStyle(section(shadowRoot, 'daemon/', 'icon')).color).toBe(rgb(token('--trees-fg-muted')));
});

test('rows keep the default cursor', async () => {
  const { shadowRoot } = await mount();
  expect([
    getComputedStyle(row(shadowRoot, 'daemon/')).cursor,
    getComputedStyle(row(shadowRoot, 'README.md')).cursor,
  ]).toEqual(['default', 'default']);
});

test('each status carries its letter', async () => {
  const { shadowRoot } = await mount();
  const letter = (path: string) => section(shadowRoot, path, 'git').querySelector('span')?.textContent;

  expect(letter('daemon/src/main.rs')).toBe('M');
  expect(letter('daemon/Cargo.toml')).toBe('A');
  expect(letter('daemon/sibling.rs')).toBe('U');
  expect(letter('vendor/')).toBeUndefined();
});

test('badges off hides the letter and keeps the colour', async () => {
  const { shadowRoot } = await mount({}, false);
  expect(getComputedStyle(section(shadowRoot, 'daemon/src/main.rs', 'git')).display).toBe('none');
  expect(getComputedStyle(section(shadowRoot, 'daemon/src/main.rs', 'content')).color).toBe(
    rgb(token('--trees-status-modified')),
  );
});

test('a folder marked only by a descendant shows nothing', async () => {
  const { shadowRoot } = await mount();
  expect(row(shadowRoot, 'daemon/').getAttribute('data-item-contains-git-change')).toBe('true');
  expect(getComputedStyle(section(shadowRoot, 'daemon/', 'git')).display).toBe('none');

  expect(getComputedStyle(section(shadowRoot, 'vendor/', 'content')).color).toBe(rgb(token('--trees-status-ignored')));
});

test('conflict shows "!" and still carries the wrong title', async () => {
  const { shadowRoot } = await mount();
  const lane = row(shadowRoot, 'daemon/src/conflict.rs').querySelector('[data-item-section="git"] > span');
  if (lane == null) {
    throw new Error('no git lane');
  }

  expect(getComputedStyle(lane, '::after').content).toBe('"!"');
  // Conflict rides their unused `deleted` slot and CSS cannot reach a `title`. Fails the day upstream grows one.
  expect(lane.getAttribute('title')).toBe('Git status: deleted');
});

test('dragging over a closed folder keeps it closed', async () => {
  const { model, shadowRoot } = await mount();

  drag('dragstart', row(shadowRoot, 'README.md'));
  drag('dragover', row(shadowRoot, 'vendor/'));
  await new Promise((resolve) => setTimeout(resolve, 1000));

  expect(isExpanded(model.current, 'vendor/')).toBe(false);
});

test('dropping onto a closed folder moves into it and keeps it closed', async () => {
  const onDropComplete = vi.fn();
  const { model, shadowRoot } = await mount({ onDropComplete });

  drag('dragstart', row(shadowRoot, 'README.md'));
  drag('dragover', row(shadowRoot, 'vendor/'));
  drag('drop', row(shadowRoot, 'vendor/'));

  expect(onDropComplete).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      draggedPaths: ['README.md'],
      target: expect.objectContaining({ directoryPath: 'vendor/' }),
    }),
    model.current,
  );
  expect([model.current?.getItem('vendor/README.md') != null, isExpanded(model.current, 'vendor/')]).toEqual([
    true,
    false,
  ]);
});

test('ignores drop onto itself in folder', async () => {
  const onDropComplete = vi.fn();
  const { shadowRoot } = await mount({ onDropComplete });

  drag('dragstart', row(shadowRoot, 'daemon/sibling.rs'));
  await vi.waitFor(() => expect(row(shadowRoot, 'daemon/sibling.rs').dataset.itemDragging).toBe('true'));
  drag('dragover', row(shadowRoot, 'daemon/sibling.rs'));
  await new Promise((resolve) => setTimeout(resolve, 100));
  drag('drop', row(shadowRoot, 'daemon/sibling.rs'));

  await vi.waitFor(() => expect(row(shadowRoot, 'daemon/sibling.rs').dataset.itemDragging).toBeUndefined());
  expect(onDropComplete).not.toHaveBeenCalled();
});

test('drops onto empty space into root', async () => {
  const onDropComplete = vi.fn();
  const { model, shadowRoot } = await mount({ onDropComplete });

  drag('dragstart', row(shadowRoot, 'daemon/sibling.rs'));
  dragOntoEmptySpace('dragover', shadowRoot);
  dragOntoEmptySpace('drop', shadowRoot);

  expect(onDropComplete).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ draggedPaths: ['daemon/sibling.rs'], target: expect.objectContaining({ kind: 'root' }) }),
    model.current,
  );
  expect([model.current?.getItem('sibling.rs') != null, model.current?.getItem('daemon/sibling.rs') != null]).toEqual([
    true,
    false,
  ]);
});

test('tints tree while dragging over empty space', async () => {
  const { shadowRoot } = await mount();
  const host = shadowRoot.host;

  drag('dragstart', row(shadowRoot, 'daemon/sibling.rs'));
  dragOntoEmptySpace('dragover', shadowRoot);
  await vi.waitFor(() => expect(host.hasAttribute('data-drop-target')).toBe(true));
  drag('dragover', row(shadowRoot, 'README.md'));
  await vi.waitFor(() => expect(host.hasAttribute('data-drop-target')).toBe(false));
});

test('reports clash on drop onto empty space', async () => {
  const onDropError = vi.fn();
  const { model, shadowRoot } = await mount({
    initialExpandedPaths: ['daemon/'],
    initialPaths: [...PATHS, 'daemon/README.md', 'daemon/LICENSE'],
    onDropError,
  });

  drag('dragstart', row(shadowRoot, 'daemon/README.md'));
  dragOntoEmptySpace('dragover', shadowRoot);
  dragOntoEmptySpace('drop', shadowRoot);

  expect(onDropError).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    expect.objectContaining({ draggedPaths: ['daemon/README.md'] }),
    model.current,
  );
  expect(model.current?.getItem('daemon/README.md')).not.toBeNull();
});

test('passes model on drop error', async () => {
  const onDropError = vi.fn();
  const { model, shadowRoot } = await mount({ initialPaths: [...PATHS, 'vendor/README.md'], onDropError });

  drag('dragstart', row(shadowRoot, 'README.md'));
  drag('dragover', row(shadowRoot, 'vendor/'));
  drag('drop', row(shadowRoot, 'vendor/'));

  expect(onDropError).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    expect.objectContaining({ draggedPaths: ['README.md'] }),
    model.current,
  );
});

test('clicking a folder toggles its expansion in the model', async () => {
  const { model, shadowRoot } = await mount();
  expect(isExpanded(model.current, 'daemon/src/')).toBe(true);

  const announced: [string, boolean][] = [];
  const stop = model.current?.onExpansion((path, expanded) => announced.push([path, expanded]));

  row(shadowRoot, 'daemon/src/').click();
  await vi.waitFor(() => expect(isExpanded(model.current, 'daemon/src/')).toBe(false));
  expect(shadowRoot.querySelectorAll('[data-type="item"]').length).toBe(ROWS - 2);
  expect(announced).toEqual([['daemon/src/', false]]);

  stop?.();
  row(shadowRoot, 'daemon/src/').click();
  await vi.waitFor(() => expect(isExpanded(model.current, 'daemon/src/')).toBe(true));
  expect(announced).toEqual([['daemon/src/', false]]);
});

test('selecting a row reports its path', async () => {
  const selections: readonly string[][] = [];
  const { shadowRoot } = await mount({
    onSelectionChange: (paths) => (selections as string[][]).push([...paths]),
  });

  row(shadowRoot, 'README.md').click();
  await vi.waitFor(() => expect(selections.at(-1)).toEqual(['README.md']));
});

test('shift-click selects the range between two rows', async () => {
  const selections: readonly string[][] = [];
  const { shadowRoot } = await mount({
    onSelectionChange: (paths) => (selections as string[][]).push([...paths]),
  });

  const click = (path: string, init: MouseEventInit = {}) => {
    const target = row(shadowRoot, path);
    target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, ...init }));
    target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, ...init }));
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
  };

  click('daemon/src/main.rs');
  click('README.md', { shiftKey: true });

  await vi.waitFor(() =>
    expect(selections.at(-1)).toEqual([
      'daemon/src/main.rs',
      'daemon/Cargo.toml',
      'daemon/sibling.rs',
      'vendor/',
      'README.md',
    ]),
  );
});

test('the indent guides do not wait for a hover', async () => {
  const { shadowRoot } = await mount();
  const guide = row(shadowRoot, 'daemon/src/main.rs').querySelector('[data-item-section="spacing-item"]');
  if (guide == null) {
    throw new Error('no indent guide');
  }

  expect(getComputedStyle(guide).opacity).toBe('1');
  expect(getComputedStyle(guide).transitionDuration).toBe('0s');
});

test('indent guides off clears the guide and keeps its width', async () => {
  const { shadowRoot } = await mount({}, undefined, false);
  const guide = row(shadowRoot, 'daemon/src/main.rs').querySelector('[data-item-section="spacing-item"]');
  if (guide == null) {
    throw new Error('no indent guide');
  }

  expect(getComputedStyle(guide).borderLeftColor).toBe('rgba(0, 0, 0, 0)');
  expect(getComputedStyle(guide).borderLeftWidth).toBe('1px');
});

test('the focus ring is keyboard-only', async () => {
  const { shadowRoot } = await mount();
  const target = row(shadowRoot, 'README.md');
  target.setAttribute('data-item-focused', 'true');
  expect(getComputedStyle(target, '::before').outlineStyle).toBe('none');

  await forcePseudoStates([{ selector: '[data-item-path="README.md"]', pseudoClasses: ['focus', 'focus-visible'] }]);
  const focused = getComputedStyle(target, '::before');
  expect(focused.outlineStyle).not.toBe('none');
  expect(focused.outlineWidth).toBe('1px');
});

test('F2 opens an inline rename input', async () => {
  const { shadowRoot } = await mount();
  await userEvent.click(row(shadowRoot, 'README.md'));
  await userEvent.keyboard('{F2}');

  const input = await vi.waitFor(() => {
    const found = shadowRoot.querySelector('input[data-item-rename-input="true"]');
    if (found == null) {
      throw new Error('no rename input');
    }
    return found;
  });
  expect(input.getAttribute('aria-label')).toBe('Rename README.md');
});

test('passes model on rename', async () => {
  const onRename = vi.fn();
  const { model, shadowRoot } = await mount({ onRename });
  await userEvent.click(row(shadowRoot, 'README.md'));
  await userEvent.keyboard('{F2}');
  const input = await vi.waitFor(() => {
    const found = shadowRoot.querySelector<HTMLInputElement>('input[data-item-rename-input="true"]');
    if (found == null) {
      throw new Error('no rename input');
    }
    return found;
  });

  await userEvent.fill(input, 'NOTES.md');
  await userEvent.keyboard('{Enter}');

  expect(onRename).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ sourcePath: 'README.md', destinationPath: 'NOTES.md' }),
    model.current,
  );
});

test('passes model on rename error', async () => {
  const onRenameError = vi.fn();
  const { model, shadowRoot } = await mount({ onRenameError });
  await userEvent.click(row(shadowRoot, 'daemon/sibling.rs'));
  await userEvent.keyboard('{F2}');
  const input = await vi.waitFor(() => {
    const found = shadowRoot.querySelector<HTMLInputElement>('input[data-item-rename-input="true"]');
    if (found == null) {
      throw new Error('no rename input');
    }
    return found;
  });

  await userEvent.fill(input, 'Cargo.toml');
  await userEvent.keyboard('{Enter}');

  expect(onRenameError).toHaveBeenCalledExactlyOnceWith(expect.any(String), model.current);
});

test('search stays disabled', async () => {
  const { model, shadowRoot } = await mount();
  expect(shadowRoot.querySelectorAll('input')).toHaveLength(0);

  await userEvent.click(row(shadowRoot, 'README.md'));
  await userEvent.keyboard('daemon');

  expect(shadowRoot.querySelectorAll('input')).toHaveLength(0);
  expect(model.current?.isSearchOpen()).toBe(false);
});

test('FileIconProvider icons reach the tree, at mount and on change', async () => {
  const lettersOf = (shadowRoot: ShadowRoot, path: string) => {
    const href = section(shadowRoot, path, 'icon').querySelector('use')?.getAttribute('href');
    return href == null ? undefined : shadowRoot.querySelector(`symbol${href} text`)?.textContent;
  };
  const letters = (text: string): FileIcons => ({
    ...DEFAULT_FILE_ICONS,
    extensions: { rs: { kind: 'letters', letters: text, tint: null } },
  });

  const screen = await render(
    <FileIconProvider icons={letters('XA')}>
      <OverridesTree />
    </FileIconProvider>,
  );
  await settleTree(ROWS);
  const shadowRoot = document.querySelector('file-tree-container')?.shadowRoot;
  if (shadowRoot == null) {
    throw new Error('no shadow root');
  }
  expect(lettersOf(shadowRoot, 'daemon/src/main.rs')).toBe('XA');

  await screen.rerender(
    <FileIconProvider icons={letters('XB')}>
      <OverridesTree />
    </FileIconProvider>,
  );
  await vi.waitFor(() => expect(lettersOf(shadowRoot, 'daemon/src/main.rs')).toBe('XB'));
});

test('IconProvider overrides reach the chevron', async () => {
  const mark = (id: string) => () => (
    <svg data-mark={id} viewBox="0 0 24 24">
      <title>{id}</title>
      <rect width="24" height="24" />
    </svg>
  );
  const icons: Partial<Icons> = { expand: mark('chevron') };

  await render(
    <IconProvider icons={icons}>
      <OverridesTree />
    </IconProvider>,
  );
  await settleTree(ROWS);
  const shadowRoot = document.querySelector('file-tree-container')?.shadowRoot;
  if (shadowRoot == null) {
    throw new Error('no shadow root');
  }

  await vi.waitFor(() =>
    expect(decodeURIComponent(shadowRoot.querySelector('#ew-chevron image')?.getAttribute('href') ?? '')).toContain(
      'data-mark="chevron"',
    ),
  );
});

test('FileIconProvider icons reach the folders, at mount and on change', async () => {
  const screen = await render(
    <FileIconProvider icons={FOLDERS}>
      <OverridesTree />
    </FileIconProvider>,
  );
  await settleTree(ROWS);
  const shadowRoot = document.querySelector('file-tree-container')?.shadowRoot;
  if (shadowRoot == null) {
    throw new Error('no shadow root');
  }

  const style = (path: string) => getComputedStyle(section(shadowRoot, path, 'icon'), '::after');
  expect([style('daemon/').backgroundImage, style('daemon/').maskImage]).toEqual([`url("${OPEN}")`, 'none']);
  expect([style('vendor/').backgroundImage, style('vendor/').maskImage]).toEqual([`url("${CLOSED}")`, 'none']);

  await screen.rerender(
    <FileIconProvider icons={DEFAULT_FILE_ICONS}>
      <OverridesTree />
    </FileIconProvider>,
  );
  expect(style('vendor/').backgroundImage).toBe('none');
  expect(style('vendor/').maskImage).toContain('data:image/svg+xml');
  expect(style('vendor/').backgroundColor).toBe(rgb(token('--trees-fg')));
});
