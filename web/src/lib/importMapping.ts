// The admin's column choices for an import (6E) and the rows they produce.
// Every column of the file goes to a product (or customer) field, to one of
// the category's fields (Grip size, Color…), to a new field, or nowhere. A
// dropdown field's file values can be renamed to the shop's own choices. The
// database checks every row again (0142–0145); this only shapes them.

import type { ParsedCsv } from './csvParse';
import type { AttributeValueType } from '../types/domain';
import type { ImportCategory } from './imports';

export type ImportKind = 'product' | 'customer';

export interface ImportFieldInfo {
  key: string;
  label: string;
  /** Read as a number: "NA" and "-" count as blank. */
  numeric?: boolean;
  /** Several columns may feed it; their text is joined with spaces (e.g. Series + Model). */
  joinable?: boolean;
}

export const PRODUCT_FIELDS: readonly ImportFieldInfo[] = [
  { key: 'brand', label: 'Brand', joinable: true },
  { key: 'name', label: 'Name', joinable: true },
  { key: 'description', label: 'Description', joinable: true },
  { key: 'price', label: 'Price', numeric: true },
  { key: 'cost', label: 'Cost', numeric: true },
  { key: 'qty', label: 'Quantity on hand', numeric: true },
  { key: 'reorder_point', label: 'Reorder point', numeric: true },
  { key: 'sku', label: 'SKU' },
  { key: 'barcode', label: 'UPC / barcode' },
  { key: 'vendor', label: 'Vendor' },
  { key: 'vendor_sku', label: 'Vendor SKU' },
  { key: 'frame_barcode', label: 'Frame barcode (one racquet)' },
];

export const CUSTOMER_FIELDS: readonly ImportFieldInfo[] = [
  { key: 'first_name', label: 'First name', joinable: true },
  { key: 'last_name', label: 'Last name', joinable: true },
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'tax_exempt_id', label: 'Tax exempt ID' },
  { key: 'player_notes', label: 'Notes', joinable: true },
  { key: 'store_credit', label: 'Store credit', numeric: true },
  { key: 'gift_card_code', label: 'Gift card code' },
  { key: 'gift_card_balance', label: 'Gift card balance', numeric: true },
  { key: 'racquet_brand', label: 'Racquet brand', joinable: true },
  { key: 'racquet_model', label: 'Racquet model', joinable: true },
  { key: 'racquet_grip', label: 'Racquet grip size' },
  { key: 'racquet_barcode', label: 'Racquet tag' },
];

export function fieldsFor(kind: ImportKind): readonly ImportFieldInfo[] {
  return kind === 'customer' ? CUSTOMER_FIELDS : PRODUCT_FIELDS;
}

export type ColumnChoice =
  | { type: 'skip' }
  | { type: 'field'; field: string }
  /** One of the category's existing fields. */
  | { type: 'attribute'; name: string }
  /** A field added to the category with this import. */
  | { type: 'new_attribute'; name: string; valueType: AttributeValueType; unit: string };

export type CategoryChoice =
  | { mode: 'fixed'; name: string }
  /** The category comes from a column; each of its values is matched to a category name. */
  | { mode: 'column'; column: string; values: Record<string, string> };

export interface NewCategory {
  name: string;
  serialized: boolean;
}

export interface ImportMapping {
  kind: ImportKind;
  category: CategoryChoice;
  columns: Record<string, ColumnChoice>;
  /** Per field: a file value → the shop's value (null leaves it blank). Values not listed go in as they are. */
  valueMaps: Record<string, Record<string, string | null>>;
  newCategories: NewCategory[];
  /** Racquets in this file are demo frames. */
  demoFrames: boolean;
}

export interface NewAttribute {
  category: string;
  name: string;
  value_type: AttributeValueType;
  unit?: string;
}

export type ImportRowData = Record<string, string | Record<string, string>>;

/** The file's own words are the keys here, so "constructor" must not find what every object has. */
export function ownValue<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}

const SKIP: ColumnChoice = { type: 'skip' };
const BLANK_NUMBERS = new Set(['na', 'n/a', '-', '—', 'none']);

export function emptyMapping(kind: ImportKind, headers: readonly string[]): ImportMapping {
  return {
    kind,
    category: { mode: 'fixed', name: '' },
    columns: Object.fromEntries(headers.map((header) => [header, SKIP])),
    valueMaps: {},
    newCategories: [],
    demoFrames: false,
  };
}

/** A first guess for a file nobody has mapped yet: columns named like a field go to it. */
export function guessMapping(kind: ImportKind, headers: readonly string[]): ImportMapping {
  const mapping = emptyMapping(kind, headers);
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  const taken = new Set<string>();
  for (const header of headers) {
    const field = fieldsFor(kind).find(
      (f) => !taken.has(f.key) && (plain(f.key) === plain(header) || plain(f.label) === plain(header)),
    );
    if (field) {
      mapping.columns[header] = { type: 'field', field: field.key };
      taken.add(field.key);
    }
  }
  return mapping;
}

/** A file layout's key, so saved choices fit the next file with the same columns. */
export function headersKey(headers: readonly string[]): string {
  return headers.map((header) => header.trim().toLowerCase()).join('|');
}

/** A category the shop has or the import adds, as it's written there; '' when there's none by that name. */
function knownCategory(name: string, mapping: ImportMapping, categories: readonly ImportCategory[]): string {
  for (const list of [categories, mapping.newCategories]) {
    const names = list.map((category) => category.name);
    const known = names.includes(name) ? name : suggestOption(name, names);
    if (known !== undefined) return known;
  }
  return '';
}

/** The file's category values, each matched as before, or by name when it's a new one ('' = still to choose). */
export function categoryValues(
  parsed: ParsedCsv,
  column: string,
  mapping: ImportMapping,
  categories: readonly ImportCategory[],
): Record<string, string> {
  const earlier = mapping.category.mode === 'column' ? mapping.category.values : {};
  return Object.fromEntries(
    distinctValues(parsed, column).map((value) => [value, knownCategory(ownValue(earlier, value) || value, mapping, categories)]),
  );
}

/**
 * Saved choices written for this file: the same layout can come with its
 * headers in another case ("PRICE" for "Price"), with category values the
 * last file didn't have, or after a category was renamed or deleted.
 */
export function fitMapping(saved: ImportMapping, parsed: ParsedCsv, categories: readonly ImportCategory[]): ImportMapping {
  const { headers } = parsed;
  const savedColumns = new Map(Object.entries(saved.columns).map(([header, choice]) => [headersKey([header]), choice]));
  const ownHeader = (column: string) => headers.find((header) => headersKey([header]) === headersKey([column])) ?? column;
  const category = (): CategoryChoice => {
    if (saved.category.mode === 'fixed') {
      return { mode: 'fixed', name: knownCategory(saved.category.name, saved, categories) };
    }
    const column = ownHeader(saved.category.column);
    return { mode: 'column', column, values: categoryValues(parsed, column, saved, categories) };
  };
  return {
    ...saved,
    category: category(),
    columns: Object.fromEntries(headers.map((header) => [header, savedColumns.get(headersKey([header])) ?? SKIP])),
  };
}

/** A field name the database accepts (0142): "Head Size (in²)" → "head_size_in". */
export function attributeKey(label: string): string {
  let key = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!/^[a-z]/.test(key)) key = `f_${key}`;
  return key.slice(0, 40).replace(/_+$/, '');
}

/** The column's distinct values, non-blank, in file order. */
export function distinctValues(parsed: ParsedCsv, column: string): string[] {
  const index = parsed.headers.indexOf(column);
  if (index < 0) return [];
  const seen = new Set<string>();
  for (const row of parsed.rows) {
    const value = (row[index] ?? '').trim();
    if (value) seen.add(value);
  }
  return [...seen];
}

/** The category names the mapping puts rows in. */
export function mappedCategoryNames(mapping: ImportMapping): string[] {
  const names =
    mapping.category.mode === 'fixed' ? [mapping.category.name] : Object.values(mapping.category.values);
  return [...new Set(names.map((name) => name.trim()).filter(Boolean))];
}

/** The fields the mapping adds, once per category its rows go in. */
export function newAttributes(mapping: ImportMapping): NewAttribute[] {
  if (mapping.kind !== 'product') return [];
  const added: NewAttribute[] = [];
  for (const choice of Object.values(mapping.columns)) {
    if (choice.type !== 'new_attribute') continue;
    for (const category of mappedCategoryNames(mapping)) {
      if (added.some((a) => a.category === category && a.name === choice.name)) continue;
      added.push({
        category,
        name: choice.name,
        value_type: choice.valueType,
        ...(choice.unit.trim() ? { unit: choice.unit.trim() } : {}),
      });
    }
  }
  return added;
}

/** The new categories the rows actually use. */
export function usedNewCategories(mapping: ImportMapping): NewCategory[] {
  const used = new Set(mappedCategoryNames(mapping).map((name) => name.toLowerCase()));
  return mapping.newCategories.filter((category) => used.has(category.name.trim().toLowerCase()));
}

/** What's missing before the rows can be checked. */
export function mappingProblems(mapping: ImportMapping): string[] {
  const problems: string[] = [];
  const choices = Object.values(mapping.columns);
  const hasField = (field: string) => choices.some((c) => c.type === 'field' && c.field === field);
  if (mapping.kind === 'product') {
    if (!hasField('name')) problems.push('Choose the column with the product name.');
    if (mapping.category.mode === 'fixed' && !mapping.category.name.trim()) {
      problems.push('Choose the category the products go in.');
    }
    if (mapping.category.mode === 'column') {
      const unmatched = Object.entries(mapping.category.values).filter(([, name]) => !name.trim());
      if (unmatched.length > 0) problems.push(`Choose a category for ${unmatched.map(([value]) => `"${value}"`).join(', ')}.`);
    }
  } else if (!hasField('first_name') && !hasField('last_name')) {
    problems.push('Choose the column with the customer’s name.');
  }
  const newNames = new Set<string>();
  for (const choice of choices) {
    if (choice.type !== 'new_attribute') continue;
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(choice.name)) {
      problems.push(`"${choice.name}" can't be a field name: use letters, numbers and _ (like head_size).`);
    } else if (newNames.has(choice.name)) {
      problems.push(`Two columns add the field "${choice.name}".`);
    }
    newNames.add(choice.name);
  }
  return problems;
}

function numericValue(raw: string): string {
  return BLANK_NUMBERS.has(raw.toLowerCase()) ? '' : raw;
}

/** The import rows the file gives under these choices, ready to stage. Blank rows are left out. */
export function buildImportRows(parsed: ParsedCsv, mapping: ImportMapping): { rowNo: number; data: ImportRowData }[] {
  const fields = new Map(fieldsFor(mapping.kind).map((field) => [field.key, field]));
  const rows: { rowNo: number; data: ImportRowData }[] = [];

  parsed.rows.forEach((cells, index) => {
    if (cells.every((cell) => cell.trim() === '')) return;
    const data: ImportRowData = {};
    const attributes: Record<string, string> = {};

    parsed.headers.forEach((header, column) => {
      const choice = ownValue(mapping.columns, header) ?? SKIP;
      const raw = (cells[column] ?? '').trim();
      if (choice.type === 'field') {
        const info = fields.get(choice.field);
        if (!info) return;
        const value = info.numeric ? numericValue(raw) : raw;
        const current = typeof data[choice.field] === 'string' ? (data[choice.field] as string) : '';
        if (!value) return;
        data[choice.field] = info.joinable && current ? `${current} ${value}` : current || value;
      } else if (choice.type === 'attribute' || choice.type === 'new_attribute') {
        if (!raw) return;
        const renamed = ownValue(ownValue(mapping.valueMaps, choice.name) ?? {}, raw);
        const value = renamed === undefined ? raw : renamed;
        if (value !== null && value !== '') attributes[choice.name] = value;
      }
    });

    if (mapping.kind === 'product') {
      if (mapping.category.mode === 'fixed') {
        data.category = mapping.category.name.trim();
      } else {
        const columnIndex = parsed.headers.indexOf(mapping.category.column);
        const value = (cells[columnIndex] ?? '').trim();
        data.category = (ownValue(mapping.category.values, value) ?? value).trim();
      }
      data.attributes = attributes;
      if (mapping.demoFrames) data.frame_status = 'demo';
    }
    rows.push({ rowNo: parsed.rowNumbers[index], data });
  });
  return rows;
}

export interface CategoryFieldInfo {
  name: string;
  /** A dropdown's choices; null for other kinds of field. */
  options: string[] | null;
}

/** The fields of every category the rows go in, by name, with their dropdown choices merged. */
export function mappedCategoryFields(mapping: ImportMapping, categories: readonly ImportCategory[]): CategoryFieldInfo[] {
  const names = mappedCategoryNames(mapping);
  const fields = new Map<string, CategoryFieldInfo>();
  for (const category of categories.filter((c) => names.includes(c.name))) {
    for (const field of category.fields) {
      const known = fields.get(field.name);
      const options = field.value_type === 'enum' ? field.options : null;
      fields.set(field.name, {
        name: field.name,
        options: known?.options && options ? [...new Set([...known.options, ...options])] : (known?.options ?? options),
      });
    }
  }
  return [...fields.values()];
}

/** Each dropdown field's choices, by field name. */
export function dropdownOptions(fields: readonly CategoryFieldInfo[]): Record<string, string[]> {
  return Object.fromEntries(fields.flatMap((field) => (field.options ? [[field.name, field.options]] : [])));
}

/**
 * For each dropdown field a column fills: the file's values that aren't one
 * of the shop's choices.
 */
export function valuesToMatch(
  parsed: ParsedCsv,
  mapping: ImportMapping,
  enumOptions: Record<string, readonly string[]>,
): { field: string; column: string; values: string[] }[] {
  const result: { field: string; column: string; values: string[] }[] = [];
  for (const [column, choice] of Object.entries(mapping.columns)) {
    if (choice.type !== 'attribute') continue;
    const options = ownValue(enumOptions, choice.name);
    if (!options) continue;
    const values = distinctValues(parsed, column).filter((value) => !options.includes(value));
    if (values.length > 0) result.push({ field: choice.name, column, values });
  }
  return result;
}

/**
 * The mapping with each dropdown value that only differs from one of the
 * shop's choices in case or spaces ("natural" for "Natural") matched to it,
 * unless the admin already chose something for it. A value to add as it is
 * is kept as itself ("natural" → "natural").
 */
export function withSuggestedValues(
  mapping: ImportMapping,
  parsed: ParsedCsv,
  categories: readonly ImportCategory[],
): ImportMapping {
  const options = dropdownOptions(mappedCategoryFields(mapping, categories));
  let valueMaps = mapping.valueMaps;
  for (const { field, values } of valuesToMatch(parsed, mapping, options)) {
    const chosen = ownValue(valueMaps, field) ?? {};
    const suggested = values.flatMap((value) => {
      const match = Object.hasOwn(chosen, value) ? undefined : suggestOption(value, options[field]);
      return match === undefined ? [] : [[value, match] as const];
    });
    if (suggested.length > 0) valueMaps = { ...valueMaps, [field]: { ...chosen, ...Object.fromEntries(suggested) } };
  }
  return valueMaps === mapping.valueMaps ? mapping : { ...mapping, valueMaps };
}

/** The shop's choice written the same way, ignoring case and spaces, if there is one. */
export function suggestOption(value: string, options: readonly string[]): string | undefined {
  const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
  return options.find((option) => plain(option) === plain(value));
}
