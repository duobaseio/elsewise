import { describe, expect, test } from 'vitest';
import { FrontendSettings } from './frontend-settings';

describe('FrontendSettings', () => {
  test('prefixes branches with elsewise by default', () => {
    expect(FrontendSettings.parse({}).workspace.defaultBranchPrefix).toBe('elsewise/');
  });

  test('keeps empty default branch prefix', () => {
    expect(FrontendSettings.parse({ workspace: { defaultBranchPrefix: '' } }).workspace.defaultBranchPrefix).toBe('');
  });

  test('activates tab on left after close by default', () => {
    expect(FrontendSettings.parse({}).workspace.closeActivation).toBe('left');
  });

  test('shows tab tooltips by default', () => {
    expect(FrontendSettings.parse({}).workspace.tabTooltips).toBe(true);
  });

  test('prefixes folders by default', () => {
    expect(FrontendSettings.parse({}).workspace.uniqueTabNames).toBe(true);
  });

  test('disables unsaved badges by default', () => {
    expect(FrontendSettings.parse({}).workspace.unsavedBadges).toBe(false);
  });

  test('keeps valid close activation', () => {
    expect(FrontendSettings.parse({ workspace: { closeActivation: 'recent' } }).workspace.closeActivation).toBe(
      'recent',
    );
  });

  test('falls back for invalid close activation', () => {
    expect(FrontendSettings.parse({ workspace: { closeActivation: 'up' } }).workspace.closeActivation).toBe('left');
  });

  test('hides dev tools menu by default', () => {
    expect(FrontendSettings.parse({}).devTools.menu).toBe(false);
  });

  test('keeps valid density', () => {
    expect(FrontendSettings.parse({ appearance: { density: 'compact' } }).appearance.density).toBe('compact');
  });

  test.each([undefined, 'spacious'])('falls back for density of %s', (density) => {
    expect(FrontendSettings.parse({ appearance: { density } }).appearance.density).toBe('comfortable');
  });

  test('uses Elsewise system icons by default', () => {
    expect(FrontendSettings.parse({}).appearance.systemIconTheme).toEqual({ source: 'elsewise', id: 'elsewise' });
  });

  test.each([
    { source: 'user', id: 'mine' },
    { source: 'plugin', plugin: '@acme/icons', id: 'acme' },
  ])('keeps system icon theme $source', (systemIconTheme) => {
    expect(FrontendSettings.parse({ appearance: { systemIconTheme } }).appearance.systemIconTheme).toEqual(
      systemIconTheme,
    );
  });

  test.each([
    'elsewise',
    { source: 'elsewise', id: 'dracula' },
    { source: 'user', id: '' },
    { source: 'plugin', id: 'acme' },
    { source: 'marketplace', id: 'acme' },
  ])('falls back for system icon theme %j', (systemIconTheme) => {
    expect(FrontendSettings.parse({ appearance: { systemIconTheme } }).appearance.systemIconTheme).toEqual({
      source: 'elsewise',
      id: 'elsewise',
    });
  });

  test('uses Elsewise file icons by default', () => {
    expect(FrontendSettings.parse({}).appearance.fileIconTheme).toEqual({ source: 'elsewise', id: 'elsewise' });
  });

  test.each([
    { source: 'user', id: 'mine' },
    { source: 'plugin', plugin: '@acme/icons', id: 'acme' },
  ])('keeps file icon theme $source', (fileIconTheme) => {
    expect(FrontendSettings.parse({ appearance: { fileIconTheme } }).appearance.fileIconTheme).toEqual(fileIconTheme);
  });

  test.each([
    'elsewise',
    { source: 'elsewise', id: 'dracula' },
    { source: 'user', id: '' },
    { source: 'plugin', id: 'acme' },
    { source: 'marketplace', id: 'acme' },
  ])('falls back for file icon theme %j', (fileIconTheme) => {
    expect(FrontendSettings.parse({ appearance: { fileIconTheme } }).appearance.fileIconTheme).toEqual({
      source: 'elsewise',
      id: 'elsewise',
    });
  });

  test('delays tooltips and hover by default', () => {
    const { appearance, editor } = FrontendSettings.parse({});

    expect(appearance.labelTooltipDelay).toBe(300);
    expect(appearance.descriptionTooltipDelay).toBe(1000);
    expect(editor.hoverDelay).toBe(300);
  });

  test.each([1, 10000])('keeps delay of %s', (delay) => {
    const { appearance, editor } = FrontendSettings.parse({
      appearance: { labelTooltipDelay: delay, descriptionTooltipDelay: delay },
      editor: { hoverDelay: delay },
    });

    expect(appearance.labelTooltipDelay).toBe(delay);
    expect(appearance.descriptionTooltipDelay).toBe(delay);
    expect(editor.hoverDelay).toBe(delay);
  });

  test.each([0, 10001, 1.5, '300'])('falls back for delay of %s', (delay) => {
    const { appearance, editor } = FrontendSettings.parse({
      appearance: { labelTooltipDelay: delay, descriptionTooltipDelay: delay },
      editor: { hoverDelay: delay },
    });

    expect(appearance.labelTooltipDelay).toBe(300);
    expect(appearance.descriptionTooltipDelay).toBe(1000);
    expect(editor.hoverDelay).toBe(300);
  });

  test.each([-4, 0, 4])('keeps line number font delta of %s', (delta) => {
    const { editor } = FrontendSettings.parse({ editor: { lineNumberFontDelta: delta } });

    expect(editor.lineNumberFontDelta).toBe(delta);
  });

  test.each([undefined, -5, 5, 0.5, '2'])('falls back for line number font delta of %s', (delta) => {
    const { editor } = FrontendSettings.parse({ editor: { lineNumberFontDelta: delta } });

    expect(editor.lineNumberFontDelta).toBe(-1);
  });
});
