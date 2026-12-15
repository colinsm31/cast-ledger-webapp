// The admin's column choices for an import (6E) and the rows they produce.
// Every column of the file goes to a product (or customer) field, to one of
// the category's fields (Grip size, Color…), to a new field, or nowhere. A
// dropdown field's file values can be renamed to the shop's own choices. The
// database checks every row again (0142–0145); this only shapes them.

import type { ParsedCsv } from './csvParse';
import type { AttributeValueType } from '../types/domain';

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

/**
 * Saved choices written for this file's own column names: the same layout can
 * come with its headers in another case ("PRICE" for "Price").
 */
export function fitMapping(saved: ImportMapping, headers: readonly string[]): ImportMapping {
  const savedColumns = new Map(Object.entries(saved.columns).map(([header, choice]) => [headersKey([header]), choice]));
  const ownHeader = (column: string) => headers.find((header) => headersKey([header]) === headersKey([column])) ?? column;
  return {
    ...saved,
    category: saved.category.mode === 'column' ? { ...saved.category, column: ownHeader(saved.category.column) } : saved.category,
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
      const choice = mapping.columns[header] ?? SKIP;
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
        const renamed = mapping.valueMaps[choice.name]?.[raw];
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
        data.category = (mapping.category.values[value] ?? value).trim();
      }
      data.attributes = attributes;
      if (mapping.demoFrames) data.frame_status = 'demo';
    }
    rows.push({ rowNo: index + 1, data });
  });
  return rows;
}

/**
 * For each dropdown field a column fills: the file's values that aren't one
 * of the shop's choices, with a suggested match (same text, any case) or
 * undefined (added as a new choice unless the admin picks one).
 */
export function valuesToMatch(
  parsed: ParsedCsv,
  mapping: ImportMapping,
  enumOptions: Record<string, readonly string[]>,
): { field: string; column: string; values: string[] }[] {
  const result: { field: string; column: string; values: string[] }[] = [];
  for (const [column, choice] of Object.entries(mapping.columns)) {
    if (choice.type !== 'attribute') continue;
    const options = enumOptions[choice.name];
    if (!options) continue;
    const values = distinctValues(parsed, column).filter((value) => !options.includes(value));
    if (values.length > 0) result.push({ field: choice.name, column, values });
  }
  return result;
}

/** The shop's choice written the same way, ignoring case and spaces, if there is one. */
export function suggestOption(value: string, options: readonly string[]): string | undefined {
  const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
  return options.find((option) => plain(option) === plain(value));
}
