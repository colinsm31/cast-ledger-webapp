// Reading a CSV file another system exported (6E imports). Handles quoted
// cells (with commas, doubled quotes and line breaks inside), CRLF or LF line
// ends, a UTF-8 byte-order mark, and blank lines. Writing CSV is in csv.ts.

export interface ParsedCsv {
  headers: string[];
  /** One entry per data row, cells in header order (missing cells are ''). */
  rows: string[][];
}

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

/** Every record in the text, cells as written (quotes removed). */
export function parseCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  const endCell = () => {
    record.push(cell);
    cell = '';
  };
  const endRecord = () => {
    endCell();
    // A blank line is no record.
    if (record.length > 1 || record[0] !== '') records.push(record);
    record = [];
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
    } else if (ch === ',') {
      endCell();
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      endRecord();
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || record.length > 0) endRecord();
  return records;
}

/** The first record as headers (trimmed), the rest as rows padded to the headers. */
export function parseCsv(text: string): ParsedCsv {
  const [first = [], ...rest] = parseCsvRecords(text);
  const headers = first.map((header) => header.trim());
  const rows = rest.map((record) => headers.map((_, index) => record[index] ?? ''));
  return { headers, rows };
}
