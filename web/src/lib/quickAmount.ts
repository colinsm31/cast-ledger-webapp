// Editing a price or cost in place (the products list): what was typed, checked
// the same way as the product form, turned into the amount to save.
import { hasSubCent } from './money';
import { parseNumberField } from './numberInput';
import { toCents } from './saleMath';

/** An amount as shown in a quick-edit box: "20.00", or "" for none. */
export function formatQuickAmount(value: number | null): string {
  return value == null ? '' : Number(value).toFixed(2);
}

/**
 * The amount to save (null to clear it), "unchanged" when the box still says
 * what's saved, or a message naming the field.
 */
export function parseQuickAmount(
  text: string,
  saved: number | null,
  label: string,
): { value: number | null } | { unchanged: true } | { error: string } {
  const parsed = parseNumberField(text, label);
  if ('error' in parsed) return parsed;
  if (hasSubCent(text)) return { error: `${label}: use at most 2 decimal places.` };
  const savedCents = saved == null ? null : toCents(Number(saved));
  const typedCents = parsed.value == null ? null : toCents(parsed.value);
  if (savedCents === typedCents) return { unchanged: true };
  return { value: parsed.value };
}
