/** Keep the artwork shortcut out of text entry, modals and browser commands. */
export function shouldToggleViewerControls(event: KeyboardEvent): boolean {
  if (
    (event.key !== "h" && event.key !== "H") ||
    event.defaultPrevented ||
    event.isComposing ||
    event.repeat ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  ) return false;

  const target = event.target as HTMLElement | null;
  return !target?.isContentEditable && !target?.closest?.(
    'input, textarea, select, [role="textbox"], [role="combobox"], [role="dialog"]',
  );
}
