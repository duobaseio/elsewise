import { type Diagnostic, linter } from '@codemirror/lint';
import { CharCategory, type Extension, Facet, Prec, StateEffect, StateField } from '@codemirror/state';
import {
  closeHoverTooltips,
  EditorView,
  hasHoverTooltips,
  hoverTooltip,
  keymap,
  showTooltip,
  type Tooltip,
} from '@codemirror/view';
import { formatKey } from '@elsewise/components/lib/platform';
import { by } from '@elsewise/core';
import {
  DEFAULT_COMMAND_GROUPS,
  DEFAULT_COMMANDS,
  DEFAULT_HOVER_SECTIONS,
  DEFAULT_KEYS,
  type EditorCommand,
  type EditorDiagnostic,
  type EditorHoverSource,
} from '@elsewise/frontend-plugin';
import { actionsAt, apply, EDITOR_APPLY_TOP_FIX, EDITOR_SHOW_ACTIONS } from '@/editor/actions';
import { diagnostics } from '@/editor/diagnostics';
import { COMMANDS } from '@/editor/editor-manager';
import { appendCode } from '@/editor/tooltip';

/**
 * The milliseconds to wait for each source's actions before showing a diagnostic without them.
 */
const FIXES_DELAY = 300;

/**
 * Whether a click in the code closes the hovers, and keeps them closed until the mouse moves away, false unless set.
 */
export const closeHoverOnClick = Facet.define<boolean, boolean>({ combine: (values) => values.some(Boolean) });

/**
 * Whether the hover prefers to appear above the code instead of below it, false unless set.
 */
export const hoverAbove = Facet.define<boolean, boolean>({ combine: (values) => values.at(-1) ?? false });

// Where the mouse was pressed in the code to close the hovers, or `null` once it has moved. Hovers stay closed while
// it's set.
const click = StateField.define<{ x: number; y: number } | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setClick)) {
        value = effect.value;
      }
    }
    return value;
  },
});

const setClick = StateEffect.define<{ x: number; y: number } | null>();

const clicks = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (view.state.facet(closeHoverOnClick) && view.contentDOM.contains(event.target as Node)) {
      view.dispatch({ effects: [setClick.of({ x: event.clientX, y: event.clientY }), closeHoverTooltips] });
    }
    return false;
  },
  mousemove(event, view) {
    const value = view.state.field(click);
    // Ignores dragging a selection, and the move to the same spot that can follow a click.
    if (value && event.buttons === 0 && (event.clientX !== value.x || event.clientY !== value.y)) {
      view.dispatch({ effects: setClick.of(null) });
    }
    return false;
  },
});

// The hover that `EDITOR_SHOW_HOVER` opened at the cursor, until the cursor moves.
const cursorHover = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setCursorHover)) {
        return effect.value;
      }
      if (effect === closeHoverTooltips) {
        return null;
      }
    }
    return tr.docChanged || tr.selection ? null : value;
  },
  provide: (field) => showTooltip.from(field),
});

const setCursorHover = StateEffect.define<Tooltip | null>();

export const EDITOR_SHOW_HOVER: EditorCommand = {
  scope: 'editor',
  id: DEFAULT_COMMANDS.editor.hover.show,
  group: DEFAULT_COMMAND_GROUPS.editor.code,
  label: 'Quick documentation',
  defaultKeys: DEFAULT_KEYS.editor.hover.show,
  // Shows the hover for the word the cursor is on, until the cursor moves.
  run(_, view) {
    const { state } = view;
    const pos = state.selection.main.head;
    const side = state.charCategorizer(pos)(state.sliceDoc(pos, pos + 1)) === CharCategory.Word ? 1 : -1;
    void lookUp(view, pos, side).then((tooltips) => {
      if (tooltips === null || view.state.doc !== state.doc || !view.state.selection.eq(state.selection)) {
        return;
      }

      // Based on `@codemirror/view`'s `HoverTooltipHost`, so that it looks like the hover under the pointer.
      view.dispatch({
        effects: setCursorHover.of({
          pos: Math.min(...tooltips.map((tooltip) => tooltip.pos)),
          end: Math.max(...tooltips.map((tooltip) => tooltip.end ?? tooltip.pos)),
          above: view.state.facet(hoverAbove),
          create: (view) => {
            const dom = Object.assign(document.createElement('div'), { className: 'cm-tooltip-hover' });
            for (const tooltip of tooltips) {
              dom.appendChild(tooltip.create(view).dom).classList.add('cm-tooltip-section');
            }
            return { dom };
          },
        }),
      });
    });
    return true;
  },
};

/**
 * Returns the extension that shows the diagnostics and the `hover` language data's sections for the code under the
 * pointer, or under the cursor on {@link EDITOR_SHOW_HOVER}. The diagnostics are at
 * {@link DEFAULT_HOVER_SECTIONS.diagnostics}.
 */
export function hover(delay?: number): Extension {
  return [
    hoverTooltip((view, pos, side) => (view.state.field(click) ? null : lookUp(view, pos, side)), {
      hideOn: (tr) => tr.docChanged,
      hoverTime: delay,
    }),
    cursorHover,
    click,
    clicks,
    keymap.of([
      {
        key: 'Escape',
        run: (view) => {
          if (!hasHoverTooltips(view.state) && !view.state.field(cursorHover)) {
            return false;
          }
          view.dispatch({ effects: closeHoverTooltips });
          return true;
        },
      },
    ]),
    // TODO: Return `[]` once it does not show a tooltip.
    // Leaves the diagnostics to the hover, which shows them with their fixes. Lowest, so that other linters' filters
    // run first and get the diagnostics.
    Prec.lowest(linter(null, { tooltipFilter: () => null as unknown as Diagnostic[] })),
  ];
}

/**
 * Returns the diagnostics and the sources' sections at `pos`, on `side` of it, or null if there are none.
 *
 * Waits for the sections and the diagnostics' actions before returning any of them, so the hover doesn't shift as they
 * arrive.
 */
async function lookUp(view: EditorView, pos: number, side: -1 | 1): Promise<Tooltip[] | null> {
  // Includes the diagnostics that only touch `pos`, whichever `side` the pointer is on, as servers' documentation does.
  const found = view.state.field(diagnostics).filter(({ from, to }) => pos >= from && pos <= to);

  const sources = view.state.languageDataAt<EditorHoverSource>('hover', pos, side);
  const [dom, tooltips] = await Promise.all([
    diagnosticsSection(view, found),
    Promise.all(sources.map(({ source }) => Promise.try(source, view, pos, side).catch(() => null))),
  ]);

  const sections: { order: number; tooltips: readonly Tooltip[] }[] = [];
  if (dom !== null) {
    sections.push({
      order: DEFAULT_HOVER_SECTIONS.diagnostics,
      tooltips: [
        {
          pos: Math.min(...found.map(({ from }) => from)),
          end: Math.max(...found.map(({ to }) => to)),
          create: () => ({ dom }),
        },
      ],
    });
  }

  for (const [i, { order = Number.POSITIVE_INFINITY }] of sources.entries()) {
    const result = tooltips[i];
    if (result) {
      sections.push({ order, tooltips: [result].flat() });
    }
  }

  const above = view.state.facet(hoverAbove);
  const shown = sections
    .toSorted(by(({ order }) => order))
    .flatMap((section) => section.tooltips.map((tooltip) => ({ ...tooltip, above })));
  return shown.length > 0 ? shown : null;
}

export async function diagnosticsSection(
  view: EditorView,
  diagnostics: readonly EditorDiagnostic[],
): Promise<HTMLElement | null> {
  if (diagnostics.length === 0) {
    return null;
  }
  const fixes = await Promise.all(
    diagnostics.map((diagnostic) => actionsAt(view, diagnostic.from, diagnostic.to, [diagnostic], FIXES_DELAY)),
  );

  // Based on `@codemirror/lint`'s `lintTooltip`.
  //
  // Returns the command's first key, after a space, or nothing if it has none.
  const commands = view.state.facet(COMMANDS);
  const key = (id: string) => {
    const binding = commands?.keymap.get().commands.get(id)?.[0];
    return binding === undefined
      ? []
      : [' ', Object.assign(document.createElement('kbd'), { textContent: formatKey(binding) })];
  };

  const dom = document.createElement('ul');
  dom.className = 'cm-tooltip-lint';
  for (const [i, diagnostic] of diagnostics.entries()) {
    // Message.
    const item = dom.appendChild(document.createElement('li'));
    item.className = `cm-diagnostic cm-diagnostic-${diagnostic.severity}`;
    const text = item.appendChild(document.createElement('span'));
    text.className = 'cm-diagnosticText';

    const message = text.appendChild(document.createElement('div'));
    message.className = 'cm-diagnosticMessage';
    if (diagnostic.renderMessage) {
      message.append(diagnostic.renderMessage(view));
    } else {
      // Plain messages still quote code in backticks, e.g. "cannot find value `x` in this scope".
      appendCode(message, diagnostic.message);
    }

    // Source of diagnostic/meta information.
    const { source, code, codeHref } = diagnostic;
    if (source !== undefined || code !== undefined) {
      const meta = text.appendChild(document.createElement('div'));
      meta.className = 'cm-diagnosticMeta';
      if (source !== undefined) {
        meta.append(source);
      }
      if (code !== undefined) {
        if (source !== undefined) {
          meta.append(' · ');
        }
        // Links only to the web, since a server or plugin can give any URI.
        meta.appendChild(
          codeHref !== undefined && /^https?:/i.test(codeHref)
            ? Object.assign(document.createElement('a'), { href: codeHref })
            : document.createElement('span'),
        ).textContent = String(code);
      }
    }

    // Fixes
    if (fixes[i].length > 0) {
      const line = text.appendChild(document.createElement('div'));
      line.className = 'cm-actions-hover';
      const append = (label: string, command: string, run: () => void) => {
        const button = Object.assign(document.createElement('button'), { type: 'button' });
        appendCode(button, label);
        button.addEventListener('click', run);
        line.append(line.childNodes.length === 0 ? '' : ' · ', button, ...key(command));
      };

      const fix = fixes[i].find((action) => action.type !== undefined);
      if (fix) {
        append(fix.label, EDITOR_APPLY_TOP_FIX.id, () => void apply(view, fix));
      }
      // Shows the actions at the diagnostic rather than wherever the cursor is.
      append('More actions', EDITOR_SHOW_ACTIONS.id, () => {
        view.dispatch({ selection: { anchor: diagnostic.from } });
        view.focus();
        view.state.facet(COMMANDS)?.run(EDITOR_SHOW_ACTIONS.id, view);
      });
    }
  }
  return dom;
}
