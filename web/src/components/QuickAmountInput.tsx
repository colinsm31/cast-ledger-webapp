import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../lib/errors';
import { formatQuickAmount, parseQuickAmount } from '../lib/quickAmount';

// A dollar amount edited in place: Enter or leaving the box saves it, Esc puts
// back what's saved. A refused amount or failed save shows why, and the box
// returns to the saved amount.
export function QuickAmountInput({
  label,
  itemLabel,
  value,
  onSave,
}: {
  /** "Price" or "Cost". */
  label: string;
  /** What the amount belongs to, for screen readers ("Price of Wilson Blade"). */
  itemLabel: string;
  value: number | null;
  /** Saves the amount; throws (or rejects) with the reason when it can't. */
  onSave: (value: number | null) => Promise<void>;
}) {
  const [text, setText] = useState(formatQuickAmount(value));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Esc puts the box back, and the blur that follows mustn't save it.
  const skipNextBlur = useRef(false);

  useEffect(() => {
    setText(formatQuickAmount(value));
  }, [value]);

  async function commit() {
    const parsed = parseQuickAmount(text, value, label);
    if ('unchanged' in parsed) {
      setText(formatQuickAmount(value));
      return;
    }
    if ('error' in parsed) {
      setError(parsed.error);
      setText(formatQuickAmount(value));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(parsed.value);
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
      setText(formatQuickAmount(value));
    }
    setSaving(false);
  }

  return (
    <label className="block text-right">
      <span className="block text-xs text-slate-500">
        {label}
        {saved && <span className="ml-1 text-green-700">✓ saved</span>}
      </span>
      <span className="inline-flex items-center gap-0.5">
        <span className="text-sm text-slate-500">$</span>
        <input
          aria-label={`${label} of ${itemLabel}`}
          value={text}
          disabled={saving}
          inputMode="decimal"
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
            setSaved(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              skipNextBlur.current = true;
              setText(formatQuickAmount(value));
              setError(null);
              e.currentTarget.blur();
            }
          }}
          onBlur={() => {
            if (skipNextBlur.current) {
              skipNextBlur.current = false;
              return;
            }
            void commit();
          }}
          className="w-20 rounded border border-slate-300 px-1.5 py-1 text-right text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
        />
      </span>
      {error && <span className="block max-w-[12rem] text-xs text-red-600">{error}</span>}
    </label>
  );
}
