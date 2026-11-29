// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode, useState } from 'react';

// Each lookup waits until the test lets it finish, like a slow network.
const pending: (() => void)[] = [];
vi.mock('../scan/resolveBarcode', () => ({
  resolveBarcode: () => new Promise((resolve) => pending.push(() => resolve({ kind: 'none' }))),
}));
vi.mock('./barcodeClash', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./barcodeClash')>()),
  barcodeInUseMessage: () => null,
}));

const { UnitBarcodeScanner } = await import('./UnitBarcodeScanner');

afterEach(() => {
  cleanup();
  pending.length = 0;
});

function Harness({ max }: { max?: number }) {
  const [barcodes, setBarcodes] = useState<(string | null)[]>([]);
  // StrictMode mounts twice, as the app does in development.
  return (
    <StrictMode>
      <UnitBarcodeScanner barcodes={barcodes} onChange={setBarcodes} max={max} />
    </StrictMode>
  );
}

const box = () => screen.getByLabelText('Scan or type a barcode') as HTMLInputElement;
function scan(code: string) {
  fireEvent.change(box(), { target: { value: code } });
  fireEvent.keyDown(box(), { key: 'Enter' });
}
async function finishLookups() {
  while (pending.length > 0) {
    pending.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe('UnitBarcodeScanner', () => {
  it('keeps both frames when two are scanned before the first lookup finishes', async () => {
    render(<Harness />);
    scan('RQ-1');
    expect(box().value).toBe('');
    scan('RQ-2');
    await finishLookups();
    await waitFor(() => expect(screen.getByText('RQ-1')).toBeTruthy());
    expect(screen.getByText('RQ-2')).toBeTruthy();
  });

  it('refuses the same code scanned twice in a row', async () => {
    render(<Harness />);
    scan('RQ-1');
    scan('RQ-1');
    await finishLookups();
    expect(await screen.findByText('Barcode RQ-1 is already in this list')).toBeTruthy();
    expect(screen.getAllByText(/RQ-1/i)).toHaveLength(2); // the frame, and the message
  });

  it('keeps a refused code listed when a good scan follows it (4C review 2)', async () => {
    render(<Harness />);
    scan('RQ-1');
    scan('RQ-1');
    scan('RQ-3');
    await finishLookups();
    expect(await screen.findByText('Barcode RQ-1 is already in this list')).toBeTruthy();
    expect(screen.getByText('RQ-3')).toBeTruthy();
  });

  it('tells the page while scans are being checked', async () => {
    const onCheckingChange = vi.fn();
    function Watched() {
      const [barcodes, setBarcodes] = useState<(string | null)[]>([]);
      return <UnitBarcodeScanner barcodes={barcodes} onChange={setBarcodes} onCheckingChange={onCheckingChange} />;
    }
    render(<Watched />);
    scan('RQ-9');
    expect(onCheckingChange).toHaveBeenLastCalledWith(true);
    await finishLookups();
    await waitFor(() => expect(onCheckingChange).toHaveBeenLastCalledWith(false));
  });

  it('stops at what is still open on the order', async () => {
    render(<Harness max={1} />);
    scan('RQ-1');
    scan('RQ-2');
    await finishLookups();
    expect(await screen.findByText('All 1 still open on the order are in the list')).toBeTruthy();
    expect(screen.queryByText('RQ-2')).toBeNull();
  });
});
