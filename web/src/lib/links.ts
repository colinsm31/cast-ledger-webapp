// Link clicks.

/** The parts of a click that say where its link opens. */
export interface LinkClick {
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  button: number;
}

/**
 * Whether a click opens its link in another tab or window (Cmd/Ctrl/Shift/Alt
 * or a middle click) rather than here, so a page's own handling of the click
 * should leave it to the browser.
 */
export function opensElsewhere(click: LinkClick): boolean {
  return click.metaKey || click.ctrlKey || click.shiftKey || click.altKey || click.button !== 0;
}
