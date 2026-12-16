// Ready-made column choices for files from other systems (6E). A preset only
// fills in the column chooser: the admin can change any choice before the
// rows are checked, and what they end up with is saved for next time.

import type { AttributeValueType } from '../types/domain';
import type { ImportCategory } from './imports';
import { emptyMapping, headersKey, type ColumnChoice, type ImportKind, type ImportMapping } from './importMapping';

export const GENERIC_SOURCE = 'Generic CSV';
export const ADVANTAGE_SOURCE = 'AdvantageServer';
export const IMPORT_SOURCES = [ADVANTAGE_SOURCE, GENERIC_SOURCE] as const;

type PresetColumn =
  | { field: string }
  /** One of the category's fields, added to it when it doesn't have it yet. */
  | { attribute: string; valueType: AttributeValueType; unit?: string };

export interface ImportPreset {
  source: string;
  /** What the file is, as the admin sees it: "AdvantageServer racquets". */
  label: string;
  headers: readonly string[];
  /** The first of these the shop has is used; else the first is added as a new category. */
  categoryNames: readonly string[];
  serialized: boolean;
  columns: Record<string, PresetColumn>;
  valueMaps?: Record<string, Record<string, string | null>>;
  demoFrames?: boolean;
}

// AdvantageServer writes grip sizes as 0–5 (0 = 4, 1 = 4 1/8 … 5 = 4 5/8).
const GRIP_SIZES: Record<string, string> = {
  '0': '4', '1': '4 1/8', '2': '4 1/4', '3': '4 3/8', '4': '4 1/2', '5': '4 5/8',
};
const GENDERS: Record<string, string> = {
  "Men's": 'men', Mens: 'men', Men: 'men', "Women's": 'women', Womens: 'women', Women: 'women',
  Junior: 'junior', Youth: 'junior', 'Adult Uni': 'unisex', Unisex: 'unisex',
};
const WIDTHS: Record<string, string> = {
  'Standard (D)': 'standard', 'Standard (B)': 'standard', Standard: 'standard', Medium: 'standard',
  'Wide (2E)': 'wide', 'Wide (D)': 'wide', Wide: 'wide', 'Narrow (2A)': 'narrow', Narrow: 'narrow',
};

const RACQUET_COLUMNS: Record<string, PresetColumn> = {
  Manufacturer: { field: 'brand' },
  Series: { field: 'name' },
  Model: { field: 'name' },
  'Grip Size': { attribute: 'grip_size', valueType: 'enum' },
  Price: { field: 'price' },
  '# in Inventory': { field: 'qty' },
  'Re-Order Point': { field: 'reorder_point' },
};

export const IMPORT_PRESETS: readonly ImportPreset[] = [
  {
    source: ADVANTAGE_SOURCE,
    label: 'AdvantageServer racquets',
    headers: ['Manufacturer', 'Series', 'Model', 'Grip Size', 'Price', 'Days In Inventory', '# in Inventory', 'Re-Order Point', '# Sold'],
    categoryNames: ['Racquets', 'Rackets'],
    serialized: true,
    columns: RACQUET_COLUMNS,
    valueMaps: { grip_size: GRIP_SIZES },
  },
  {
    source: ADVANTAGE_SOURCE,
    label: 'AdvantageServer demo racquets',
    headers: ['Manufacturer', 'Series', 'Model', 'Grip Size', 'Price', 'Days In Inventory', '# in Inventory'],
    categoryNames: ['Racquets', 'Rackets'],
    serialized: true,
    columns: RACQUET_COLUMNS,
    valueMaps: { grip_size: GRIP_SIZES },
    demoFrames: true,
  },
  {
    source: ADVANTAGE_SOURCE,
    label: 'AdvantageServer strings',
    headers: ['Manufacturer', 'Model', 'Color', 'Gauge', 'Re-Stringing Price', 'Raw String Price', 'Sets Available', 'Re-Order Point'],
    categoryNames: ['Strings'],
    serialized: false,
    columns: {
      Manufacturer: { field: 'brand' },
      Model: { field: 'name' },
      Color: { attribute: 'color', valueType: 'text' },
      Gauge: { attribute: 'gauge', valueType: 'enum' },
      'Raw String Price': { field: 'price' },
      'Sets Available': { field: 'qty' },
      'Re-Order Point': { field: 'reorder_point' },
    },
  },
  {
    source: ADVANTAGE_SOURCE,
    label: 'AdvantageServer shoes',
    headers: ['Manufacturer', 'Model', 'Type', 'Gender', 'Size', 'Width', 'Color', 'Price', 'In Stock', 'Re-Order'],
    categoryNames: ['Shoes'],
    serialized: false,
    columns: {
      Manufacturer: { field: 'brand' },
      Model: { field: 'name' },
      Gender: { attribute: 'gender', valueType: 'enum' },
      Size: { attribute: 'size', valueType: 'text' },
      Width: { attribute: 'width', valueType: 'enum' },
      Color: { attribute: 'color', valueType: 'text' },
      Price: { field: 'price' },
      'In Stock': { field: 'qty' },
      'Re-Order': { field: 'reorder_point' },
    },
    valueMaps: { gender: GENDERS, width: WIDTHS },
  },
  {
    source: ADVANTAGE_SOURCE,
    label: 'AdvantageServer clothing',
    headers: ['Gender', 'Type', 'Manufacturer', 'Model', 'Size', 'Color', 'Price', 'In Stock', 'Re-Order'],
    categoryNames: ['Clothing', 'Apparel'],
    serialized: false,
    columns: {
      Gender: { attribute: 'gender', valueType: 'enum' },
      Type: { attribute: 'style', valueType: 'text' },
      Manufacturer: { field: 'brand' },
      Model: { field: 'name' },
      Size: { attribute: 'size', valueType: 'text' },
      Color: { attribute: 'color', valueType: 'text' },
      Price: { field: 'price' },
      'In Stock': { field: 'qty' },
      'Re-Order': { field: 'reorder_point' },
    },
    valueMaps: { gender: GENDERS },
  },
  {
    source: ADVANTAGE_SOURCE,
    label: 'AdvantageServer other products',
    headers: ['Product Type', 'Manufacturer', 'Model', 'Size', 'Color', 'Price', 'In Stock', 'Re-Order'],
    categoryNames: ['Other', 'Accessories'],
    serialized: false,
    columns: {
      'Product Type': { attribute: 'type', valueType: 'text' },
      Manufacturer: { field: 'brand' },
      Model: { field: 'name' },
      Size: { attribute: 'size', valueType: 'text' },
      Color: { attribute: 'color', valueType: 'text' },
      Price: { field: 'price' },
      'In Stock': { field: 'qty' },
      'Re-Order': { field: 'reorder_point' },
    },
  },
];

/** The preset for a file with exactly these columns, if one fits. */
export function findPreset(headers: readonly string[]): ImportPreset | undefined {
  const key = headersKey(headers);
  return IMPORT_PRESETS.find((preset) => headersKey(preset.headers) === key);
}

/**
 * The preset's choices for this shop: its category (or a new one), each
 * column as one of that category's fields or a new field, and dropdown
 * renames kept only where the shop has the target value.
 */
export function mappingFromPreset(
  preset: ImportPreset,
  headers: readonly string[],
  categories: readonly ImportCategory[],
): ImportMapping {
  const kind: ImportKind = 'product';
  const mapping = emptyMapping(kind, headers);
  const lower = (text: string) => text.toLowerCase();
  const category =
    preset.categoryNames
      .map((name) => categories.find((c) => lower(c.name) === lower(name)))
      .find((c) => c !== undefined) ?? null;
  const categoryName = category?.name ?? preset.categoryNames[0];
  mapping.category = { mode: 'fixed', name: categoryName };
  if (!category) mapping.newCategories = [{ name: categoryName, serialized: preset.serialized }];
  mapping.demoFrames = preset.demoFrames ?? false;

  const presetColumns = new Map(Object.entries(preset.columns).map(([header, column]) => [headersKey([header]), column]));
  for (const header of headers) {
    const column = presetColumns.get(headersKey([header]));
    if (!column) continue;
    let choice: ColumnChoice;
    if ('field' in column) {
      choice = { type: 'field', field: column.field };
    } else {
      const existing = category?.fields.find((f) => f.name === column.attribute);
      if (existing) {
        choice = { type: 'attribute', name: existing.name };
        const renames = preset.valueMaps?.[existing.name];
        if (renames && existing.value_type === 'enum') {
          const kept = Object.entries(renames).filter(([, to]) => to === null || existing.options.includes(to));
          if (kept.length > 0) mapping.valueMaps[existing.name] = Object.fromEntries(kept);
        }
      } else {
        // A new dropdown would start with no choices, so it takes the file's values as text.
        const valueType = column.valueType === 'enum' ? 'text' : column.valueType;
        choice = { type: 'new_attribute', name: column.attribute, valueType, unit: column.unit ?? '' };
      }
    }
    mapping.columns[header] = choice;
  }
  return mapping;
}
