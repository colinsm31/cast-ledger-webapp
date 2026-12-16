// Reading a CSV file another system exported (6E imports). Handles quoted
// cells (with commas, doubled quotes and line breaks inside), CRLF or LF line
// ends, a UTF-8 byte-order mark, blank lines, and files separated by semicolons
// or tabs instead of commas. Writing CSV is in csv.ts.

export interface ParsedCsv {
  /** The column names, each different: a repeated one is "Price (2)", an unnamed one "Column 3". */
  headers: string[];
  /** One entry per data row, cells in header order (missing cells are ''). */
  rows: string[][];
  /** Each row's number as a spreadsheet shows it (the column names are row 1). */
  rowNumbers: number[];
  /** Rows (by that number) with more or fewer cells than there are columns. */
  unevenRows: number[];
}

export interface CsvRecord {
  cells: string[];
  /** Counting every row from 1, blank ones too. */
  rowNumber: number;
}

const DELIMITERS = [',', ';', '\t'] as const;

/**
 * A file's bytes as text. Older systems save CSV in Windows' own encoding, not
 * UTF-8; reading that as UTF-8 would turn é into �.
 */
export function decodeCsv(bytes: ArrayBuffer): { text: string; fromWindows: boolean } {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), fromWindows: false };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), fromWindows: true };
  }
}

/** What separates the cells: whichever of , ; and tab the first row has most of, outside quotes. */
function findDelimiter(text: string): string {
  const counts = new Map<string, number>(DELIMITERS.map((delimiter) => [delimiter, 0]));
  let quoted = false;
  let started = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (started) break;
      continue;
    } else if (!quoted && counts.has(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    started = true;
  }
  return DELIMITERS.reduce((best, delimiter) => ((counts.get(delimiter) ?? 0) > (counts.get(best) ?? 0) ? delimiter : best));
}

/** Every record in the text, cells as written (quotes removed). Throws when a quote is never closed. */
export function parseCsvRecords(text: string): CsvRecord[] {
  const delimiter = findDelimiter(text);
  const records: CsvRecord[] = [];
  let record: string[] = [];
  let rowNumber = 1;
  let cell = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  const endCell = () => {
    record.push(cell);
    cell = '';
  };
  const endRecord = () => {
    endCell();
    // A blank line is no record, but a spreadsheet still counts it as a row.
    if (record.length > 1 || record[0] !== '') records.push({ cells: record, rowNumber });
    record = [];
    rowNumber += 1;
  };

  for (; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell === '') {
      quoted = true;
    } else if (ch === delimiter) {
      endCell();
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRecord();
    } else {
      cell += ch;
    }
  }
  if (quoted) {
    // Everything after it was read as one cell, so the rows below would be lost.
    throw new Error(`Row ${rowNumber} has a quote mark (") that is never closed, so the rows after it can't be read. Fix it in the file and choose it again.`);
  }
  if (cell !== '' || record.length > 0) endRecord();
  return records;
}

/** Column names with no two the same (ignoring case), so each column has its own choice. */
function uniqueHeaders(names: readonly string[]): string[] {
  const used = new Set<string>();
  const named = new Set(names.map((name) => name.toLowerCase()));
  return names.map((name, index) => {
    const base = name || `Column ${index + 1}`;
    let header = base;
    for (let copy = 2; used.has(header.toLowerCase()) || (header !== name && named.has(header.toLowerCase())); copy++) {
      header = `${base} (${copy})`;
    }
    used.add(header.toLowerCase());
    return header;
  });
}

/** The first record as headers (trimmed), the rest as rows padded to the headers. */
export function parseCsv(text: string): ParsedCsv {
  const [first, ...rest] = parseCsvRecords(text);
  const names = (first?.cells ?? []).map((header) => header.trim());
  // Columns at the end with no name and nothing in them aren't columns.
  const filled = (index: number) => rest.some((record) => (record.cells[index] ?? '').trim() !== '');
  while (names.length > 0 && names.at(-1) === '' && !filled(names.length - 1)) names.pop();

  const headers = uniqueHeaders(names);
  const uneven = ({ cells }: CsvRecord) =>
    cells.length < headers.length || cells.slice(headers.length).some((cell) => cell.trim() !== '');
  return {
    headers,
    rows: rest.map(({ cells }) => headers.map((_, index) => cells[index] ?? '')),
    rowNumbers: rest.map((record) => record.rowNumber),
    unevenRows: rest.filter(uneven).map((record) => record.rowNumber),
  };
}

/** "Row 5 has…" / "Rows 5, 8 and 3 more have…": rows whose cells may be under the wrong column, or null. */
export function unevenRowsNote(rowNumbers: readonly number[]): string | null {
  if (rowNumbers.length === 0) return null;
  const shown = rowNumbers.slice(0, 5).join(', ');
  const more = rowNumbers.length > 5 ? ` and ${rowNumbers.length - 5} more` : '';
  return `${rowNumbers.length === 1 ? 'Row' : 'Rows'} ${shown}${more} ${
    rowNumbers.length === 1 ? 'has' : 'have'
  } more or fewer cells than there are columns. Check that nothing is under the wrong column.`;
}
