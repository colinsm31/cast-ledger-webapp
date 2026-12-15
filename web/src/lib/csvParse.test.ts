import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCsv, parseCsvRecords } from './csvParse';

describe('parseCsvRecords', () => {
  it('reads plain cells and both line ends', () => {
    expect(parseCsvRecords('a,b\r\n1,2\n3,4')).toEqual([['a', 'b'], ['1', '2'], ['3', '4']]);
  });

  it('reads quoted cells with commas, quotes and line breaks', () => {
    expect(parseCsvRecords('name,note\n"Smith, Jo","said ""hi""\nthen left"\n')).toEqual([
      ['name', 'note'],
      ['Smith, Jo', 'said "hi"\nthen left'],
    ]);
  });

  it('drops a byte-order mark and blank lines, keeps empty cells', () => {
    expect(parseCsvRecords('﻿a,b\n\n1,\n,2\n')).toEqual([['a', 'b'], ['1', ''], ['', '2']]);
  });

  it('reads nothing from an empty file', () => {
    expect(parseCsvRecords('')).toEqual([]);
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
    });
  });

  it('copes with a file of headers only, or nothing', () => {
    expect(parseCsv('a,b')).toEqual({ headers: ['a', 'b'], rows: [] });
    expect(parseCsv('')).toEqual({ headers: [], rows: [] });
  });
});

describe('decodeCsv', () => {
  it('reads UTF-8, and a Windows file that isn’t', () => {
    expect(decodeCsv(new TextEncoder().encode('Café').buffer as ArrayBuffer)).toEqual({ text: 'Café', fromWindows: false });
    expect(decodeCsv(new Uint8Array([0x43, 0x61, 0x66, 0xe9]).buffer)).toEqual({ text: 'Café', fromWindows: true });
  });
});
