import { useRef, useState } from 'react';
import { useScannerCapture } from './useScannerCapture';

// A scan box for a list built by scanning: hands each code on (to a scan
// queue) and is empty again at once, so a second scan never lands on the
// first. A scan made with the focus outside a text box is caught too.
export function QueuedScanBox({
  onCode,
  label,
  placeholder,
  buttonLabel,
  checking,
}: {
  onCode: (code: string) => void;
  label: string;
  placeholder: string;
  buttonLabel: string;
  /** Codes are still being looked up. */
  checking: boolean;
}) {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function send(code: string) {
    const trimmed = code.trim();
    if (trimmed) onCode(trimmed);
  }

  useScannerCapture(send, inputRef);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const code = text;
        setText('');
        send(code);
        inputRef.current?.focus();
      }}
      className="space-y-1"
    >
      <span className="flex gap-2">
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          {buttonLabel}
        </button>
      </span>
      {checking && <span className="block text-xs text-slate-500">Looking it up…</span>}
    </form>
  );
}
