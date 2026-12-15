import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv, parseCsvRecords, unevenRowsNote } from './csvParse';

const cellsOf = (text: string) => parseCsvRecords(text).map((record) => record.cells);

describe('parseCsvRecords', () => {
  it('reads plain cells and both line ends', () => {
    expect(cellsOf('a,b\r\n1,2\n3,4')).toEqual([['a', 'b'], ['1', '2'], ['3', '4']]);
  });

  it('reads quoted cells with commas, quotes and line breaks', () => {
    expect(cellsOf('name,note\n"Smith, Jo","said ""hi""\nthen left"\n')).toEqual([
      ['name', 'note'],
      ['Smith, Jo', 'said "hi"\nthen left'],
    ]);
  });

  it('drops a byte-order mark and blank lines, keeps empty cells', () => {
    expect(cellsOf('\ufeffa,b\n\n1,\n,2\n')).toEqual([['a', 'b'], ['1', ''], ['', '2']]);
  });

  it('reads nothing from an empty file', () => {
    expect(parseCsvRecords('')).toEqual([]);
  });

  it('reads old Mac line ends', () => {
    expect(cellsOf('a,b\r1,2\r')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('reads files separated by semicolons or tabs', () => {
    expect(cellsOf('Model;Price\nBlade;12,50\n')).toEqual([['Model', 'Price'], ['Blade', '12,50']]);
    expect(cellsOf('Model\tNote\nBlade\t"a\tb"\n')).toEqual([['Model', 'Note'], ['Blade', 'a\tb']]);
    // Only the first row's own separators count, not ones inside a name.
    expect(cellsOf('\n"a;b;c",d\n1,2\n')).toEqual([['a;b;c', 'd'], ['1', '2']]);
  });

  it('keeps a quote mark inside a cell, and refuses one that’s never closed', () => {
    expect(cellsOf('Model,Size\nBag,12" wide\n')[1]).toEqual(['Bag', '12" wide']);
    expect(() => parseCsvRecords('Model,Note\nBlade,ok\nClash,"new\nSpeed,ok\n')).toThrow(/^Row 3 has a quote mark/);
  });

  it('numbers rows as a spreadsheet does, blank rows and all', () => {
    expect(parseCsvRecords('a,b\n\n"1\n1",2\n3,4\n').map((record) => record.rowNumber)).toEqual([1, 3, 4]);
  });
});

describe('parseCsv', () => {
  it('splits headers from rows and pads short rows', () => {
    expect(parseCsv(' Manufacturer ,Model,Price\nBabolat,Pure Drive,229\nHead,Speed\n')).toEqual({
      headers: ['Manufacturer', 'Model', 'Price'],
      rows: [
        ['Babolat', 'Pure Drive', '229'],
        ['Head', 'Speed', ''],
      ],
      rowNumbers: [2, 3],
      unevenRows: [3],
    });
  });

  it('copes with a file of headers only, or nothing', () => {
    expect(parseCsv('a,b')).toEqual({ headers: ['a', 'b'], rows: [], rowNumbers: [], unevenRows: [] });
    expect(parseCsv('')).toEqual({ headers: [], rows: [], rowNumbers: [], unevenRows: [] });
  });

  it('gives repeated and unnamed columns their own names', () => {
    expect(parseCsv('Price,,PRICE,Price (2),Price\n1,2,3,4,5\n').headers).toEqual(['Price', 'Column 2', 'PRICE (3)', 'Price (2)', 'Price (4)']);
  });

  it('drops unnamed empty columns at the end', () => {
    expect(parseCsv('Model,Price,,\nBlade,5,,\n')).toMatchObject({ headers: ['Model', 'Price'], rows: [['Blade', '5']], unevenRows: [] });
    expect(parseCsv('Model,,\nBlade,,x\n').headers).toEqual(['Model', 'Column 2', 'Column 3']);
  });

  it('points out rows with too many or too few cells', () => {
    expect(parseCsv('a,b\n1,2,3\n1,2,\n1\n').unevenRows).toEqual([2, 4]);
  });
});

describe('unevenRowsNote', () => {
  it('names the first few rows', () => {
    expect(unevenRowsNote([])).toBeNull();
    expect(unevenRowsNote([4])).toMatch(/^Row 4 has more or fewer cells/);
    expect(unevenRowsNote([2, 3, 4, 5, 6, 7, 8])).toMatch(/^Rows 2, 3, 4, 5, 6 and 2 more have/);
  });
});

describe('decodeCsv', () => {
  it('reads UTF-8, and a Windows file that isn’t', () => {
    expect(decodeCsv(new TextEncoder().encode('Café').buffer as ArrayBuffer)).toEqual({ text: 'Café', fromWindows: false });
    expect(decodeCsv(new Uint8Array([0x43, 0x61, 0x66, 0xe9]).buffer)).toEqual({ text: 'Café', fromWindows: true });
  });
});
