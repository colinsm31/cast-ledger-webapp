// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CountQtyRow } from './CountLineRows';
import type { StockCountLine } from '../../lib/stockCounts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function windowFocused() {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
}

function line(counted: number | null): StockCountLine {
  return {
    product_id: 'p1',
    counted_qty: counted,
    in_area: true,
    products: { brand: 'Wilson', name: 'Pro Overgrip', attributes: {} },
  } as unknown as StockCountLine;
}

describe('CountQtyRow', () => {
  it('leaving the box without typing never saves the number it showed over a scan made meanwhile', () => {
    windowFocused();
    const onSave = vi.fn(async () => undefined);
    const { rerender } = render(<CountQtyRow line={line(3)} onSave={onSave} onScan={vi.fn()} readOnly={false} />);
    const box = screen.getByLabelText('Wilson Pro Overgrip counted') as HTMLInputElement;
    fireEvent.focus(box);
    rerender(<CountQtyRow line={line(4)} onSave={onSave} onScan={vi.fn()} readOnly={false} />);
    expect(box.value).toBe('4');
    fireEvent.blur(box);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves a number that was typed', () => {
    windowFocused();
    const onSave = vi.fn(async () => undefined);
    render(<CountQtyRow line={line(3)} onSave={onSave} onScan={vi.fn()} readOnly={false} />);
    const box = screen.getByLabelText('Wilson Pro Overgrip counted');
    fireEvent.focus(box);
    fireEvent.change(box, { target: { value: '7' } });
    fireEvent.blur(box);
    expect(onSave).toHaveBeenCalledWith('p1', 7);
  });
});
