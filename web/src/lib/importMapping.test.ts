import { describe, expect, it } from 'vitest';
import { parseCsv } from './csvParse';
import {
  attributeKey,
  buildImportRows,
  distinctValues,
  emptyMapping,
  fitMapping,
  guessMapping,
  headersKey,
  mappingProblems,
  newAttributes,
  suggestOption,
  usedNewCategories,
  valuesToMatch,
  type ImportMapping,
} from './importMapping';

const racquets = parseCsv(
  [
    'Manufacturer,Series,Model,Grip Size,Price,Days In Inventory,# in Inventory,Re-Order Point',
    'Babolat,Pure,Aero,2,"$1,229.00",336,4,NA',
    'Head,,Speed MP,3,249,10,1,2',
    ',,,,,,,',
  ].join('\n'),
);

function racquetMapping(): ImportMapping {
  return {
    ...emptyMapping('product', racquets.headers),
    category: { mode: 'fixed', name: 'Racquets' },
    columns: {
      Manufacturer: { type: 'field', field: 'brand' },
      Series: { type: 'field', field: 'name' },
      Model: { type: 'field', field: 'name' },
      'Grip Size': { type: 'attribute', name: 'grip_size' },
      Price: { type: 'field', field: 'price' },
      'Days In Inventory': { type: 'skip' },
      '# in Inventory': { type: 'field', field: 'qty' },
      'Re-Order Point': { type: 'field', field: 'reorder_point' },
    },
    valueMaps: { grip_size: { '2': '4 1/4', '3': '4 3/8' } },
  };
}

describe('small helpers', () => {
  it('keys a layout by its columns', () => {
    expect(headersKey([' Model ', 'PRICE'])).toBe('model|price');
  });
  it('makes field names the database accepts', () => {
    expect(attributeKey('Head Size (in²)')).toBe('head_size_in');
    expect(attributeKey('# Sold')).toBe('sold');
    expect(attributeKey('2nd Color')).toBe('f_2nd_color');
    expect(attributeKey('x'.repeat(60))).toHaveLength(40);
  });
  it('lists a column’s distinct values', () => {
    expect(distinctValues(racquets, 'Grip Size')).toEqual(['2', '3']);
    expect(distinctValues(racquets, 'Nope')).toEqual([]);
  });
  it('suggests the shop’s own spelling', () => {
    expect(suggestOption('natural ', ['Natural', 'Black'])).toBe('Natural');
    expect(suggestOption('Nat', ['Natural'])).toBeUndefined();
  });
});

describe('guessMapping', () => {
  it('maps columns named like a field, once each', () => {
    const mapping = guessMapping('customer', ['First Name', 'last_name', 'E-mail', 'Email', 'Shoe']);
    expect(mapping.columns).toEqual({
      'First Name': { type: 'field', field: 'first_name' },
      last_name: { type: 'field', field: 'last_name' },
      'E-mail': { type: 'field', field: 'email' },
      Email: { type: 'skip' },
      Shoe: { type: 'skip' },
    });
  });
});

describe('buildImportRows', () => {
  it('joins name columns, renames dropdown values, blanks NA and leaves out empty rows', () => {
    expect(buildImportRows(racquets, racquetMapping())).toEqual([
      {
        rowNo: 1,
        data: {
          brand: 'Babolat', name: 'Pure Aero', price: '$1,229.00', qty: '4',
          category: 'Racquets', attributes: { grip_size: '4 1/4' },
        },
      },
      {
        rowNo: 2,
        data: {
          brand: 'Head', name: 'Speed MP', price: '249', qty: '1', reorder_point: '2',
          category: 'Racquets', attributes: { grip_size: '4 3/8' },
        },
      },
    ]);
  });

  it('marks demo frames and takes the category from a column', () => {
    const file = parseCsv('Type,Model\nShoe,Gel\nSock,Ultra\n');
    const mapping: ImportMapping = {
      ...emptyMapping('product', file.headers),
      category: { mode: 'column', column: 'Type', values: { Shoe: 'Shoes', Sock: 'Clothing' } },
      columns: { Type: { type: 'skip' }, Model: { type: 'field', field: 'name' } },
      demoFrames: true,
    };
    expect(buildImportRows(file, mapping).map((r) => [r.data.category, r.data.frame_status])).toEqual([
      ['Shoes', 'demo'],
      ['Clothing', 'demo'],
    ]);
  });

  it('leaves a value renamed to blank out of the fields', () => {
    const mapping = racquetMapping();
    mapping.valueMaps.grip_size['2'] = null;
    expect(buildImportRows(racquets, mapping)[0].data.attributes).toEqual({});
  });

  it('builds customer rows without category or fields', () => {
    const file = parseCsv('First,Last,Credit\nJo,Smith,NA\n');
    const mapping: ImportMapping = {
      ...emptyMapping('customer', file.headers),
      columns: {
        First: { type: 'field', field: 'first_name' },
        Last: { type: 'field', field: 'last_name' },
        Credit: { type: 'field', field: 'store_credit' },
      },
    };
    expect(buildImportRows(file, mapping)).toEqual([{ rowNo: 1, data: { first_name: 'Jo', last_name: 'Smith' } }]);
  });
});

describe('what the mapping adds and needs', () => {
  it('adds a new field to each category the rows go in', () => {
    const mapping: ImportMapping = {
      ...emptyMapping('product', ['A', 'B']),
      category: { mode: 'column', column: 'A', values: { x: 'Shoes', y: 'Bags', z: 'Shoes' } },
      columns: { A: { type: 'skip' }, B: { type: 'new_attribute', name: 'season', valueType: 'text', unit: ' ' } },
      newCategories: [{ name: 'Bags', serialized: false }, { name: 'Unused', serialized: false }],
    };
    expect(newAttributes(mapping)).toEqual([
      { category: 'Shoes', name: 'season', value_type: 'text' },
      { category: 'Bags', name: 'season', value_type: 'text' },
    ]);
    expect(usedNewCategories(mapping)).toEqual([{ name: 'Bags', serialized: false }]);
  });

  it('asks for a name column, a category and good field names', () => {
    const mapping = emptyMapping('product', ['A', 'B']);
    mapping.columns.B = { type: 'new_attribute', name: 'Bad Name', valueType: 'text', unit: '' };
    expect(mappingProblems(mapping)).toEqual([
      'Choose the column with the product name.',
      'Choose the category the products go in.',
      '"Bad Name" can\'t be a field name: use letters, numbers and _ (like head_size).',
    ]);
    expect(mappingProblems(racquetMapping())).toEqual([]);
    expect(mappingProblems(emptyMapping('customer', ['A']))).toEqual(['Choose the column with the customer’s name.']);
  });

  it('names category values still to match', () => {
    const mapping: ImportMapping = {
      ...racquetMapping(),
      category: { mode: 'column', column: 'Manufacturer', values: { Babolat: 'Racquets', Head: '' } },
    };
    expect(mappingProblems(mapping)).toEqual(['Choose a category for "Head".']);
  });

  it('lists dropdown values the shop doesn’t have yet', () => {
    expect(valuesToMatch(racquets, racquetMapping(), { grip_size: ['4 1/4', '2'] })).toEqual([
      { field: 'grip_size', column: 'Grip Size', values: ['3'] },
    ]);
    expect(valuesToMatch(racquets, racquetMapping(), {})).toEqual([]);
  });
});

describe('fitMapping', () => {
  it('reads saved choices for the same columns in another case', () => {
    const saved: ImportMapping = { ...racquetMapping(), category: { mode: 'column', column: 'Manufacturer', values: { Head: 'Racquets' } } };
    const headers = racquets.headers.map((header) => header.toUpperCase());
    const fitted = fitMapping(saved, headers);
    expect(Object.keys(fitted.columns)).toEqual(headers);
    expect(fitted.columns.PRICE).toEqual({ type: 'field', field: 'price' });
    expect(fitted.category).toMatchObject({ mode: 'column', column: 'MANUFACTURER' });
  });
});
