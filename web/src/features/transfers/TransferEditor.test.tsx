// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

const saveTransfer = vi.fn(async (_id: string | null, _draft: { frames: { unitId: string }[] }) => 'tr-1');
const sendTransfer = vi.fn(async (_id: string) => {});
const cancelTransfer = vi.fn(async (_id: string) => {});
let answerFrame: Record<string, () => void> = {};
vi.mock('../../lib/transfers', async (original) => ({
  ...(await original<typeof import('../../lib/transfers')>()),
  saveTransfer: (id: string | null, draft: never) => saveTransfer(id, draft),
  sendTransfer: (id: string) => sendTransfer(id),
  cancelTransfer: (id: string) => cancelTransfer(id),
  // Answers only when told to, so a second scan can arrive first.
  findFrameHere: (code: string) =>
    new Promise((resolve) => {
      if (code === 'GONE') answerFrame[code] = () => resolve(null);
      else
      answerFrame[code] = () => resolve({ id: `unit-${code}`, label: `${code} · Blade`, status: 'in_stock' });
    }),
}));
vi.mock('../../lib/locations', () => ({
  fetchAvailable: async () => ({ data: [{ product_id: 'p1', on_hand: 3, committed: 1, available: 2 }], error: null }),
}));
vi.mock('../../lib/settings', () => ({ useSettings: () => ({ settings: { block_oversell: false } }) }));
vi.mock('../../app/StoreContext', () => ({
  useStore: () => ({ store: { id: 'main', name: 'Main store' }, stores: [{ id: 'main', name: 'Main store' }, { id: 'east', name: 'Eastside' }] }),
}));
const useUnsavedChanges = vi.fn();
vi.mock('../../app/BackContext', () => ({ useUnsavedChanges: (unsaved: boolean) => useUnsavedChanges(unsaved) }));
vi.mock('../purchasing/PoProductSearch', () => ({
  PoProductSearch: ({ onPick }: { onPick: (product: unknown) => void }) => (
    <button onClick={() => onPick({ id: 'p1', brand: 'Luxilon', name: 'ALU Power', is_serialized: false })}>pick string</button>
  ),
}));
const { TransferEditor } = await import('./TransferEditor');

const onSaved = vi.fn();
function open() {
  render(
    <MemoryRouter>
      <TransferEditor transfer={null} onSaved={onSaved} />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'east' } });
}
const scan = (code: string) => {
  const box = screen.getByLabelText('Frame barcode');
  fireEvent.change(box, { target: { value: code } });
  fireEvent.submit(box.closest('form')!);
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  answerFrame = {};
});

it('sends the same draft again after a refused send, not a second one', async () => {
  sendTransfer.mockRejectedValueOnce(new Error('Only 0 of ALU Power on hand here'));
  open();
  fireEvent.click(screen.getByText('pick string'));
  fireEvent.click(screen.getByText('Send now'));
  expect(await screen.findByText('Only 0 of ALU Power on hand here')).toBeTruthy();
  expect(onSaved).not.toHaveBeenCalled();
  expect(screen.getByText('Cancel this transfer')).toBeTruthy();
  fireEvent.click(screen.getByText('Send now'));
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith('tr-1'));
  expect(saveTransfer.mock.calls.map(([id]) => id)).toEqual([null, 'tr-1']);
});

it('cancels the draft a refused send left behind', async () => {
  sendTransfer.mockRejectedValueOnce(new Error('refused'));
  open();
  fireEvent.click(screen.getByText('pick string'));
  fireEvent.click(screen.getByText('Send now'));
  fireEvent.click(await screen.findByText('Cancel this transfer'));
  await waitFor(() => expect(cancelTransfer).toHaveBeenCalledWith('tr-1'));
});

it('warns about stock, and about leaving with changes', async () => {
  open();
  fireEvent.click(screen.getByText('pick string'));
  expect(useUnsavedChanges).toHaveBeenLastCalledWith(true);
  fireEvent.change(screen.getByLabelText('How many Luxilon ALU Power'), { target: { value: '3' } });
  expect(await screen.findByText('Takes 1 set aside for string jobs here.')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('How many Luxilon ALU Power'), { target: { value: '5' } });
  expect(screen.getByText('Only 3 on hand here: sending 5 leaves -2.')).toBeTruthy();
  fireEvent.click(screen.getByText('Save draft'));
  await waitFor(() => expect(useUnsavedChanges).toHaveBeenLastCalledWith(false));
});

it('keeps both frames of two quick scans, and waits for them before saving', async () => {
  open();
  scan('RQ-1');
  expect((screen.getByLabelText('Frame barcode') as HTMLInputElement).value).toBe('');
  scan('RQ-2');
  fireEvent.click(screen.getByText('Save draft'));
  expect(saveTransfer).not.toHaveBeenCalled();
  answerFrame['RQ-1']();
  await waitFor(() => expect(answerFrame['RQ-2']).toBeTruthy());
  answerFrame['RQ-2']();
  await waitFor(() => expect(saveTransfer).toHaveBeenCalledOnce());
  expect(saveTransfer.mock.calls[0][1].frames.map((frame) => frame.unitId)).toEqual(['unit-RQ-1', 'unit-RQ-2']);
});

it("doesn't send when a frame scanned just before the click is refused", async () => {
  open();
  fireEvent.click(screen.getByText('pick string'));
  scan('GONE');
  fireEvent.click(screen.getByText('Send now'));
  answerFrame['GONE']();
  await waitFor(() => expect((screen.getByText('Send now') as HTMLButtonElement).disabled).toBe(false));
  expect(screen.getByText('No frame GONE at Main store.')).toBeTruthy();
  expect(saveTransfer).not.toHaveBeenCalled();
});
