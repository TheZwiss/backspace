export function isElectron(): boolean {
  return typeof window !== 'undefined' && typeof window.backspace !== 'undefined';
}

export function isElectronMac(): boolean {
  return isElectron() && window.backspace?.platform === 'darwin';
}

export function getElectronAPI(): BackspaceElectronAPI | null {
  return window.backspace ?? null;
}

/**
 * Show the desktop app's instance picker without forgetting the saved
 * instance: the picker pre-fills it and offers Cancel, and the saved URL only
 * changes when the user connects somewhere else. This is the recovery bridge's
 * 'change-instance' action, the same path the tray and macOS menu items take,
 * so it needs nothing newer from the desktop app than the recovery bridge.
 * `clearInstanceUrl` is the destructive variant (the picker opens empty).
 */
export function openInstancePicker(): void {
  window.backspace?.recoveryAction('change-instance');
}
