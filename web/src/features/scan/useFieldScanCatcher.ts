import { useRef, type KeyboardEvent } from 'react';
import { createScanBuffer } from '../../lib/scanBuffer';

// MARK: - Helpers

/** What a field held before a scanned code was typed onto its end. */
export function withoutScannedCode(value: string, code: string): string {
  return value.endsWith(code) ? value.slice(0, value.length - code.length) : value;
}

// MARK: - Hook

/**
 * Catches a hardware scan typed into a text box (useScannerCapture leaves text
 * boxes alone). A scanner types its code very fast and then presses Enter;
 * when that happens here the code is taken back out of the box and handed to
 * `onScan`, so a scan made while, say, a quantity box has focus is counted
 * instead of saved as the quantity. Normal typing is untouched.
 *
 * Usage: `onKeyDown={(e) => { if (catchScan(e, text, setText)) return; … }}`.
 * Returns true when the key completed a scan (its Enter is then cancelled).
 */
export function useFieldScanCatcher(onScan: (code: string) => void) {
  const bufferRef = useRef(createScanBuffer());
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  return function catchScan(
    e: KeyboardEvent<HTMLInputElement>,
    value: string,
    setValue: (value: string) => void,
  ): boolean {
    const code = bufferRef.current.feed(
      {
        key: e.key,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        altGraph: e.getModifierState?.('AltGraph') ?? false,
      },
      e.timeStamp,
    );
    if (!code) return false;
    e.preventDefault();
    setValue(withoutScannedCode(value, code));
    onScanRef.current(code);
    return true;
  };
}
