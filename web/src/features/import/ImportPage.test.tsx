// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImportCategory, ImportRowResult } from '../../lib/imports';
import type { ImportMapping } from '../../lib/importMapping';

const categories: ImportCategory[] = [
  {
    name: 'Rackets',
    serialized: true,
    fields: [{ name: 'grip_size', value_type: 'enum', required: false, options: ['4 1/8', '4 1/4'] }],
  },
];
let savedMapping: ImportMapping | null = null;
const saveMapping = vi.fn(async (..._args: unknown[]) => undefined);
const stageImport = vi.fn(async (_input: unknown) => ({ batchId: 'b1', summary: { new: 1, update: 0, skip: 0, error: 1 } }));
const postImport = vi.fn(async (..._args: unknown[]) => ({ new: 1, update: 0, skip: 0, error: 1 }));
const confirm = vi.fn(async () => true);
const checkedRows: ImportRowResult[] = [
  { row_no: 1, kind: 'product', data: { brand: 'Babolat', name: 'Boost Aero' }, action: 'new', message: 'New product · 4 frames' },
  { row_no: 2, kind: 'product', data: { brand: 'Head', name: '' }, action: 'error', message: 'No name' },
];

vi.mock('../../lib/imports', async (importActual) => ({
  ...(await importActual<typeof import('../../lib/imports')>()),
  fetchImportCategories: async () => categories,
  fetchImportBatches: async () => [],
  fetchSavedMapping: async () => savedMapping,
  saveMapping: (...args: unknown[]) => saveMapping(...args),
  stageImport: (input: unknown) => stageImport(input),
  previewImport: async () => ({ new: 1, update: 0, skip: 0, error: 1 }),
  fetchImportRows: async () => checkedRows,
  postImport: (...args: unknown[]) => postImport(...args),
  cancelImport: vi.fn(),
}));
vi.mock('../../components/Dialog', () => ({ useDialog: () => ({ confirm }) }));
vi.mock('../../app/BackContext', () => ({ useBack: () => undefined }));

const { ImportPage } = await import('./ImportPage');

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const RACQUETS_CSV = [
  'Manufacturer,Series,Model,Grip Size,Price,Days In Inventory,# in Inventory,Re-Order Point,# Sold',
  'Babolat,Boost,Aero,2,109.00,336,4,NA,11',
  'Head,,,9,99,1,1,NA,0',
].join('\n');

function chooseFile(text: string, name = 'racquets.csv') {
  const file = new File([text], name, { type: 'text/csv' });
  fireEvent.change(screen.getByLabelText('CSV file'), { target: { files: [file] } });
}

describe('ImportPage', () => {
  it('fills in an AdvantageServer file’s columns, checks it and brings it in', async () => {
    render(<ImportPage />);
    await screen.findByLabelText('CSV file');
    chooseFile(RACQUETS_CSV);

    expect(await screen.findByText(/Choices start from the AdvantageServer racquets layout/)).toBeTruthy();
    expect((screen.getByLabelText('Bring in Grip Size as') as HTMLSelectElement).value).toBe('attr:grip_size');
    expect((screen.getByLabelText('Bring in # Sold as') as HTMLSelectElement).value).toBe('skip');
    // "2" is renamed to the shop's grip size; "9" isn't a choice yet.
    expect((screen.getByLabelText('grip_size value 2') as HTMLSelectElement).value).toBe('4 1/4');
    expect((screen.getByLabelText('grip_size value 9') as HTMLSelectElement).value).toBe('__add');

    // A column becomes a new field of the category.
    fireEvent.change(screen.getByLabelText('Bring in # Sold as'), { target: { value: 'new' } });
    expect((screen.getByLabelText('New field name for # Sold') as HTMLInputElement).value).toBe('sold');

    fireEvent.click(screen.getByRole('button', { name: 'Check 2 rows' }));
    await waitFor(() => expect(stageImport).toHaveBeenCalled());
    expect(saveMapping).toHaveBeenCalledWith('AdvantageServer', expect.stringContaining('manufacturer|series'), expect.anything());
    const input = stageImport.mock.calls[0][0] as { rows: { data: Record<string, unknown> }[]; newAttributes: unknown[] };
    expect(input.rows[0].data).toMatchObject({ brand: 'Babolat', name: 'Boost Aero', attributes: { grip_size: '4 1/4', sold: '11' } });
    expect(input.newAttributes).toEqual([{ category: 'Rackets', name: 'sold', value_type: 'text' }]);

    // Problems are shown first; the rest can come in without them.
    expect(await screen.findByText('No name')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bring in 1, leave 1 out' }));
    await waitFor(() => expect(postImport).toHaveBeenCalledWith('b1', true));
    expect(await screen.findByText('Brought in: 1 new · 1 with problems.')).toBeTruthy();
  });

  it('uses the choices saved for files like this one, and asks for what’s missing', async () => {
    savedMapping = {
      kind: 'product',
      category: { mode: 'fixed', name: '' },
      columns: { Manufacturer: { type: 'field', field: 'brand' } },
      valueMaps: {},
      newCategories: [],
      demoFrames: false,
    };
    render(<ImportPage />);
    await screen.findByLabelText('CSV file');
    chooseFile(RACQUETS_CSV);
    expect(await screen.findByText(/the choices saved last time/)).toBeTruthy();
    expect(screen.getByText('Choose the column with the product name.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Check 2 rows' }) as HTMLButtonElement).disabled).toBe(true);
    savedMapping = null;
  });

  it('guesses a customer file’s columns from their names', async () => {
    render(<ImportPage />);
    fireEvent.change(await screen.findByLabelText('Import from'), { target: { value: 'Generic CSV' } });
    fireEvent.change(screen.getByLabelText("What's in the file"), { target: { value: 'customer' } });
    chooseFile('First Name,Last Name,Email,Shoe\nJo,Smith,jo@x.test,9\n', 'customers.csv');
    expect(await screen.findByText(/columns named like AceStock’s fields/)).toBeTruthy();
    expect((screen.getByLabelText('Bring in Email as') as HTMLSelectElement).value).toBe('field:email');
    expect((screen.getByLabelText('Bring in Shoe as') as HTMLSelectElement).value).toBe('skip');
    expect(screen.queryByText('Category')).toBeNull();
  });

  it('says so when a file has no rows', async () => {
    render(<ImportPage />);
    await screen.findByLabelText('CSV file');
    chooseFile('Name,Price\n', 'empty.csv');
    expect(await screen.findByText('empty.csv has no rows to bring in.')).toBeTruthy();
  });
});
