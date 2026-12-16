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
const fetchSavedMapping = vi.fn(async (_source: string, _key: string) => savedMapping);
const saveMapping = vi.fn(async (..._args: unknown[]) => undefined);
const stageImport = vi.fn(async (_input: unknown) => ({ batchId: 'b1', summary: { new: 1, update: 0, skip: 0, error: 1 } }));
const postImport = vi.fn(async (..._args: unknown[]) => ({ new: 1, update: 0, skip: 0, error: 1 }));
const cancelImport = vi.fn(async (_batchId: string) => undefined);
const useUnsavedChanges = vi.fn();
const confirm = vi.fn(async () => true);
const checkedRows: ImportRowResult[] = [
  { row_no: 1, kind: 'product', data: { brand: 'Babolat', name: 'Boost Aero' }, action: 'new', message: 'New product · 4 frames' },
  { row_no: 2, kind: 'product', data: { brand: 'Head', name: '' }, action: 'error', message: 'No name' },
];

vi.mock('../../lib/imports', async (importActual) => ({
  ...(await importActual<typeof import('../../lib/imports')>()),
  fetchImportCategories: async () => categories,
  fetchImportBatches: async () => [],
  fetchSavedMapping: (source: string, key: string) => fetchSavedMapping(source, key),
  saveMapping: (...args: unknown[]) => saveMapping(...args),
  stageImport: (input: unknown) => stageImport(input),
  previewImport: async () => ({ new: 1, update: 0, skip: 0, error: 1 }),
  fetchImportRows: async () => checkedRows,
  postImport: (...args: unknown[]) => postImport(...args),
  cancelImport: (batchId: string) => cancelImport(batchId),
}));
vi.mock('../../components/Dialog', () => ({ useDialog: () => ({ confirm }) }));
vi.mock('../../app/BackContext', () => ({
  useBack: () => undefined,
  useUnsavedChanges: (unsaved: boolean) => void useUnsavedChanges(unsaved),
}));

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
    // It can be fixed and chosen again.
    expect((screen.getByLabelText('CSV file') as HTMLInputElement).value).toBe('');
    chooseFile('Name,Price\nCap,5\n', 'empty.csv');
    expect(await screen.findByRole('button', { name: 'Check 1 row' })).toBeTruthy();
  });

  it('explains a file it can’t read, and points out rows that don’t fit the columns', async () => {
    render(<ImportPage />);
    await screen.findByLabelText('CSV file');
    chooseFile('Name,Price\n"Cap,5\nHat,6\n');
    expect(await screen.findByText(/Row 2 has a quote mark/)).toBeTruthy();
    chooseFile('Name,Price\nCap,5,9\nHat,6\n');
    expect(await screen.findByText(/Row 2 has more or fewer cells/)).toBeTruthy();
  });

  it('keeps the last file chosen when an earlier one answers late', async () => {
    let answerFirst: (mapping: ImportMapping | null) => void = () => undefined;
    fetchSavedMapping.mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)));
    render(<ImportPage />);
    await screen.findByLabelText('CSV file');
    chooseFile('Name,Price\nCap,5\n', 'first.csv');
    await waitFor(() => expect(fetchSavedMapping).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Reading the file…')).toBeTruthy();
    chooseFile('Name,Cost\nHat,5\n', 'second.csv');
    expect(await screen.findByText('second.csv')).toBeTruthy();
    answerFirst(null);
    await Promise.resolve();
    expect(screen.queryByText('first.csv')).toBeNull();
    expect(screen.getByText('second.csv')).toBeTruthy();
  });

  it('checks once however often it’s clicked, and a second check replaces the first', async () => {
    render(<ImportPage />);
    await screen.findByLabelText('CSV file');
    chooseFile(RACQUETS_CSV);
    const button = await screen.findByRole('button', { name: 'Check 2 rows' });
    expect(useUnsavedChanges).toHaveBeenLastCalledWith(true);
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByText('No name');
    expect(stageImport).toHaveBeenCalledTimes(1);
    expect(useUnsavedChanges).toHaveBeenLastCalledWith(false);

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(cancelImport).not.toHaveBeenCalled();
    stageImport.mockResolvedValueOnce({ batchId: 'b2', summary: { new: 1, update: 0, skip: 0, error: 1 } });
    fireEvent.click(await screen.findByRole('button', { name: 'Check 2 rows' }));
    await waitFor(() => expect(cancelImport).toHaveBeenCalledWith('b1'));
    await screen.findByText('No name');
    expect(cancelImport).toHaveBeenCalledTimes(1);
  });

  it('stays on the choices when the check fails', async () => {
    stageImport.mockRejectedValueOnce(new Error('network down'));
    render(<ImportPage />);
    await screen.findByLabelText('CSV file');
    chooseFile(RACQUETS_CSV);
    fireEvent.click(await screen.findByRole('button', { name: 'Check 2 rows' }));
    expect(await screen.findByText('network down')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Check 2 rows' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('matches a dropdown value in another case, and can still add it as it is', async () => {
    categories[0].fields[0].options.push('Oversize');
    render(<ImportPage />);
    await screen.findByLabelText('CSV file');
    chooseFile(RACQUETS_CSV.replace('Aero,2,', 'Aero,oversize,'));
    const picker = (await screen.findByLabelText('grip_size value oversize')) as HTMLSelectElement;
    expect(picker.value).toBe('Oversize');
    fireEvent.change(picker, { target: { value: '__add' } });
    expect((screen.getByLabelText('grip_size value oversize') as HTMLSelectElement).value).toBe('__add');
    categories[0].fields[0].options.pop();
  });
});
