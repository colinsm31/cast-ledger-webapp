import { describe, expect, it } from 'vitest';
import { findPreset, mappingFromPreset } from './importProfiles';
import type { ImportCategory } from './imports';

const RACQUET_HEADERS = ['Manufacturer', 'Series', 'Model', 'Grip Size', 'Price', 'Days In Inventory', '# in Inventory', 'Re-Order Point', '# Sold'];

const categories: ImportCategory[] = [
  {
    name: 'Rackets',
    serialized: true,
    fields: [{ name: 'grip_size', value_type: 'enum', required: false, options: ['4 1/8', '4 1/4', '4 3/8'] }],
  },
];

describe('findPreset', () => {
  it('knows AdvantageServer files by their columns, in any case', () => {
    expect(findPreset(RACQUET_HEADERS)?.label).toBe('AdvantageServer racquets');
    expect(findPreset(RACQUET_HEADERS.slice(0, 7))?.demoFrames).toBe(true);
    expect(findPreset(['manufacturer', 'model', 'color', 'gauge', 're-stringing price', 'raw string price', 'sets available', 're-order point'])?.label)
      .toBe('AdvantageServer strings');
    expect(findPreset(['Name', 'Price'])).toBeUndefined();
  });
});

describe('mappingFromPreset', () => {
  it('uses the shop’s category and fields, keeping renames to values it has', () => {
    const mapping = mappingFromPreset(findPreset(RACQUET_HEADERS)!, RACQUET_HEADERS, categories);
    expect(mapping.category).toEqual({ mode: 'fixed', name: 'Rackets' });
    expect(mapping.newCategories).toEqual([]);
    expect(mapping.columns['Grip Size']).toEqual({ type: 'attribute', name: 'grip_size' });
    expect(mapping.columns['Days In Inventory']).toEqual({ type: 'skip' });
    expect(mapping.columns.Series).toEqual({ type: 'field', field: 'name' });
    expect(mapping.valueMaps.grip_size).toEqual({ '1': '4 1/8', '2': '4 1/4', '3': '4 3/8' });
  });

  it('fits a file whose headers are in another case', () => {
    const headers = RACQUET_HEADERS.map((header) => header.toLowerCase());
    const mapping = mappingFromPreset(findPreset(headers)!, headers, categories);
    expect(mapping.columns.price).toEqual({ type: 'field', field: 'price' });
    expect(mapping.columns['grip size']).toEqual({ type: 'attribute', name: 'grip_size' });
  });

  it('adds the category and its fields when the shop has neither', () => {
    const headers = ['Gender', 'Type', 'Manufacturer', 'Model', 'Size', 'Color', 'Price', 'In Stock', 'Re-Order'];
    const mapping = mappingFromPreset(findPreset(headers)!, headers, []);
    expect(mapping.category).toEqual({ mode: 'fixed', name: 'Clothing' });
    expect(mapping.newCategories).toEqual([{ name: 'Clothing', serialized: false }]);
    expect(mapping.columns.Gender).toEqual({ type: 'new_attribute', name: 'gender', valueType: 'text', unit: '' });
    expect(mapping.valueMaps).toEqual({});
  });
});
