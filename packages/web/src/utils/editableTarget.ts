/**
 * Input types that hold text the user types, selects and pastes. A range,
 * checkbox or button input has no text menu worth keeping.
 */
const TEXT_INPUT_TYPES = new Set([
  'text', 'search', 'url', 'tel', 'email', 'password', 'number',
]);

/**
 * Whether a right click on `target` belongs to the platform's text menu
 * (Cut/Copy/Paste, spelling) rather than to an app menu around it.
 *
 * App menus (`onContextMenu` on a message, a folder header…) cancel the
 * event; a field inside such a wrapper would then lose the browser's menu,
 * and in the desktop app the native one main builds (see
 * `packages/desktop/src/nativeContextMenu.ts`). A wrapper that can contain a
 * field returns early, without `preventDefault`, when this is true.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const field = target.closest('input, textarea, [contenteditable]');
  if (!field) return false;
  if (field instanceof HTMLTextAreaElement) return !field.disabled;
  if (field instanceof HTMLInputElement) return !field.disabled && TEXT_INPUT_TYPES.has(field.type);
  return field instanceof HTMLElement && field.isContentEditable;
}
