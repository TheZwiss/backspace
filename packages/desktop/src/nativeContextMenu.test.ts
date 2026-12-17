import { describe, it, expect, vi } from 'vitest';
import type { MenuItemConstructorOptions } from 'electron';
import {
  buildNativeContextMenuTemplate,
  MAX_SPELLING_SUGGESTIONS,
  type NativeContextMenuActions,
  type NativeContextMenuParams,
} from './nativeContextMenu';

const ALL_EDIT_FLAGS = {
  canUndo: true,
  canRedo: true,
  canCut: true,
  canCopy: true,
  canPaste: true,
  canSelectAll: true,
};

function params(overrides: Partial<NativeContextMenuParams> = {}): NativeContextMenuParams {
  return {
    isEditable: false,
    editFlags: { ...ALL_EDIT_FLAGS },
    selectionText: '',
    misspelledWord: '',
    dictionarySuggestions: [],
    linkURL: '',
    mediaType: 'none',
    hasImageContents: false,
    ...overrides,
  };
}

function actions(): NativeContextMenuActions {
  return {
    replaceMisspelling: vi.fn(),
    addToDictionary: vi.fn(),
    copyText: vi.fn(),
    copyImage: vi.fn(),
  };
}

/** Labels, with separators as '---', so a whole menu reads as one array. */
function shape(template: MenuItemConstructorOptions[]): string[] {
  return template.map((item) => (item.type === 'separator' ? '---' : String(item.label)));
}

function click(item: MenuItemConstructorOptions | undefined): void {
  // Electron passes (menuItem, window, event); the menu's handlers read none of them.
  (item?.click as (() => void) | undefined)?.();
}

describe('buildNativeContextMenuTemplate', () => {
  it('offers nothing on plain page background, so no menu opens', () => {
    expect(buildNativeContextMenuTemplate(params(), actions(), 'en')).toEqual([]);
  });

  it('gives a text field the editing items, bound to the native roles', () => {
    const template = buildNativeContextMenuTemplate(params({ isEditable: true }), actions(), 'en');
    expect(shape(template)).toEqual(['Undo', 'Redo', '---', 'Cut', 'Copy', 'Paste', 'Select All']);
    expect(template.filter((item) => item.role).map((item) => item.role))
      .toEqual(['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll']);
  });

  it('greys out what the field cannot do right now', () => {
    const template = buildNativeContextMenuTemplate(params({
      isEditable: true,
      editFlags: { ...ALL_EDIT_FLAGS, canUndo: false, canCut: false, canCopy: false },
    }), actions(), 'en');
    const enabled = Object.fromEntries(template.filter((item) => item.role).map((item) => [item.role, item.enabled]));
    expect(enabled).toEqual({ undo: false, redo: true, cut: false, copy: false, paste: true, selectAll: true });
  });

  it('puts spelling suggestions first, capped, and replaces the word with the one picked', () => {
    const suggestions = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'];
    const menuActions = actions();
    const template = buildNativeContextMenuTemplate(params({
      isEditable: true,
      misspelledWord: 'onee',
      dictionarySuggestions: suggestions,
    }), menuActions, 'en');
    expect(shape(template).slice(0, MAX_SPELLING_SUGGESTIONS + 2))
      .toEqual([...suggestions.slice(0, MAX_SPELLING_SUGGESTIONS), 'Add to Dictionary', '---']);

    click(template[1]);
    expect(menuActions.replaceMisspelling).toHaveBeenCalledWith('two');
    click(template[MAX_SPELLING_SUGGESTIONS]);
    expect(menuActions.addToDictionary).toHaveBeenCalledWith('onee');
  });

  it('says so when a misspelled word has no suggestion', () => {
    const template = buildNativeContextMenuTemplate(params({ isEditable: true, misspelledWord: 'qzxv' }), actions(), 'en');
    expect(template[0]).toMatchObject({ label: 'No Spelling Suggestions', enabled: false });
    expect(template[1]).toMatchObject({ label: 'Add to Dictionary' });
  });

  it('offers Copy alone on selected page text', () => {
    const template = buildNativeContextMenuTemplate(params({ selectionText: 'hello' }), actions(), 'en');
    expect(template).toEqual([{ role: 'copy', label: 'Copy' }]);
  });

  it('ignores a selection made only of whitespace', () => {
    expect(buildNativeContextMenuTemplate(params({ selectionText: ' \n ' }), actions(), 'en')).toEqual([]);
  });

  it('copies a web link, and only a web link', () => {
    const menuActions = actions();
    const template = buildNativeContextMenuTemplate(params({ linkURL: 'https://example.org/a' }), menuActions, 'en');
    expect(shape(template)).toEqual(['Copy Link']);
    click(template[0]);
    expect(menuActions.copyText).toHaveBeenCalledWith('https://example.org/a');

    expect(shape(buildNativeContextMenuTemplate(params({ linkURL: 'mailto:a@example.org' }), actions(), 'en'))).toEqual(['Copy Link']);
    expect(buildNativeContextMenuTemplate(params({ linkURL: 'javascript:alert(1)' }), actions(), 'en')).toEqual([]);
    expect(buildNativeContextMenuTemplate(params({ linkURL: 'not a url' }), actions(), 'en')).toEqual([]);
  });

  it('copies a loaded image, not one that failed to load', () => {
    const menuActions = actions();
    const template = buildNativeContextMenuTemplate(params({ mediaType: 'image', hasImageContents: true }), menuActions, 'en');
    expect(shape(template)).toEqual(['Copy Image']);
    click(template[0]);
    expect(menuActions.copyImage).toHaveBeenCalledOnce();

    expect(buildNativeContextMenuTemplate(params({ mediaType: 'image', hasImageContents: false }), actions(), 'en')).toEqual([]);
  });

  it('separates the groups when several apply', () => {
    const template = buildNativeContextMenuTemplate(params({
      selectionText: 'link text',
      linkURL: 'https://example.org',
      mediaType: 'image',
      hasImageContents: true,
    }), actions(), 'en');
    expect(shape(template)).toEqual(['Copy', '---', 'Copy Link', '---', 'Copy Image']);
  });

  it('speaks the language main was given', () => {
    const template = buildNativeContextMenuTemplate(params({ isEditable: true }), actions(), 'de');
    expect(shape(template)).toEqual(['Rückgängig', 'Wiederholen', '---', 'Ausschneiden', 'Kopieren', 'Einfügen', 'Alles auswählen']);
  });
});
