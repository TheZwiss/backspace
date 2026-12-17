/**
 * The native right-click menu for what the page leaves to the platform.
 *
 * A browser shows its own menu on a right click the page does not claim:
 * Cut/Copy/Paste in a text field, Copy on selected text, Copy Link on a link,
 * Copy Image on an image. Electron shows nothing unless the app builds that
 * menu itself, so without this module a text field in the desktop app has no
 * way to paste with the mouse, and spell-check suggestions are never offered.
 *
 * The web client opens its own menus (messages, members, channels…) by
 * cancelling the `contextmenu` event; Chromium then never asks for a native
 * menu and `webContents` emits no `context-menu`. This menu therefore only
 * ever appears where the browser's would.
 *
 * The template is built from plain values so it is testable in Node; main
 * supplies the actions that need a live `webContents`.
 */
import type { MenuItemConstructorOptions } from 'electron';
import { translateDesktop, type DesktopLanguage, type DesktopStringKey } from './l10n';

/** The subset of Electron's `ContextMenuParams` the menu reads. */
export interface NativeContextMenuParams {
  isEditable: boolean;
  editFlags: {
    canUndo: boolean;
    canRedo: boolean;
    canCut: boolean;
    canCopy: boolean;
    canPaste: boolean;
    canSelectAll: boolean;
  };
  selectionText: string;
  misspelledWord: string;
  dictionarySuggestions: string[];
  linkURL: string;
  mediaType: string;
  hasImageContents: boolean;
}

export interface NativeContextMenuActions {
  /** Replaces the misspelled word under the pointer with `suggestion`. */
  replaceMisspelling: (suggestion: string) => void;
  /** Adds `word` to the custom spell-check dictionary. */
  addToDictionary: (word: string) => void;
  /** Writes `text` to the clipboard. */
  copyText: (text: string) => void;
  /** Copies the image under the pointer to the clipboard. */
  copyImage: () => void;
}

/** Chromium's own menu shows at most this many spelling suggestions. */
export const MAX_SPELLING_SUGGESTIONS = 5;

/** Only web links are worth copying; `javascript:`, `blob:` and the like are not. */
function isCopyableLink(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' || protocol === 'mailto:';
  } catch {
    return false;
  }
}

/**
 * The menu for one right click, in the browser's order: spelling, editing,
 * link, image. Empty when there is nothing to offer, in which case no menu
 * opens (a right click on plain page background).
 */
export function buildNativeContextMenuTemplate(
  params: NativeContextMenuParams,
  actions: NativeContextMenuActions,
  language: DesktopLanguage,
): MenuItemConstructorOptions[] {
  const t = (key: DesktopStringKey): string => translateDesktop(language, key);
  const groups: MenuItemConstructorOptions[][] = [];

  if (params.isEditable && params.misspelledWord) {
    const word = params.misspelledWord;
    const suggestions = params.dictionarySuggestions.slice(0, MAX_SPELLING_SUGGESTIONS);
    groups.push([
      ...(suggestions.length > 0
        ? suggestions.map((suggestion): MenuItemConstructorOptions => ({
            label: suggestion,
            click: () => actions.replaceMisspelling(suggestion),
          }))
        : [{ label: t('context.noSuggestions'), enabled: false }]),
      { label: t('context.addToDictionary'), click: () => actions.addToDictionary(word) },
    ]);
  }

  if (params.isEditable) {
    const flags = params.editFlags;
    groups.push(
      [
        { role: 'undo', label: t('context.undo'), enabled: flags.canUndo },
        { role: 'redo', label: t('context.redo'), enabled: flags.canRedo },
      ],
      [
        { role: 'cut', label: t('context.cut'), enabled: flags.canCut },
        { role: 'copy', label: t('context.copy'), enabled: flags.canCopy },
        { role: 'paste', label: t('context.paste'), enabled: flags.canPaste },
        { role: 'selectAll', label: t('context.selectAll'), enabled: flags.canSelectAll },
      ],
    );
  } else if (params.selectionText.trim()) {
    groups.push([{ role: 'copy', label: t('context.copy') }]);
  }

  if (isCopyableLink(params.linkURL)) {
    const link = params.linkURL;
    groups.push([{ label: t('context.copyLink'), click: () => actions.copyText(link) }]);
  }

  if (params.mediaType === 'image' && params.hasImageContents) {
    groups.push([{ label: t('context.copyImage'), click: () => actions.copyImage() }]);
  }

  return groups.flatMap((group, index) => (index === 0 ? group : [{ type: 'separator' as const }, ...group]));
}
