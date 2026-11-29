// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuickAmountInput } from './QuickAmountInput';
import { parseQuickAmount } from '../lib/quickAmount';

afterEach(cleanup);

const box = () => screen.getByLabelText('Price of Lux ALU') as HTMLInputElement;

describe('parseQuickAmount', () => {
  it('saves a changed amount, clears an emptied one, and skips an unchanged one', () => {
    expect(parseQuickAmount('21.5', 20, 'Price')).toEqual({ value: 21.5 });
    expect(parseQuickAmount(' ', 20, 'Price')).toEqual({ value: null });
    expect(parseQuickAmount('20.00', 20, 'Price')).toEqual({ unchanged: true });
    expect(parseQuickAmount('', null, 'Price')).toEqual({ unchanged: true });
  });

  it('refuses what the product form refuses', () => {
    expect(parseQuickAmount('2o', 20, 'Price')).toHaveProperty('error');
    expect(parseQuickAmount('-1', 20, 'Cost')).toEqual({ error: "Cost can't be negative." });
    expect(parseQuickAmount('1.005', 20, 'Price')).toEqual({ error: 'Price: use at most 2 decimal places.' });
  });
});

describe('QuickAmountInput', () => {
  it('saves on Enter and says so', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<QuickAmountInput label="Price" itemLabel="Lux ALU" value={20} onSave={onSave} />);
    expect(box().value).toBe('20.00');
    fireEvent.change(box(), { target: { value: '22' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    fireEvent.blur(box());
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(22));
    expect(await screen.findByText('✓ saved')).toBeTruthy();
  });

  it('puts the saved amount back on Esc, without saving', () => {
    const onSave = vi.fn();
    render(<QuickAmountInput label="Price" itemLabel="Lux ALU" value={20} onSave={onSave} />);
    fireEvent.change(box(), { target: { value: '99' } });
    fireEvent.keyDown(box(), { key: 'Escape' });
    fireEvent.blur(box());
    expect(box().value).toBe('20.00');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows why a typed amount is refused and goes back to the saved one', () => {
    const onSave = vi.fn();
    render(<QuickAmountInput label="Price" itemLabel="Lux ALU" value={20} onSave={onSave} />);
    fireEvent.change(box(), { target: { value: '-3' } });
    fireEvent.blur(box());
    expect(screen.getByText("Price can't be negative.")).toBeTruthy();
    expect(box().value).toBe('20.00');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows why a save failed and goes back to the saved amount', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("That product couldn't be changed from this account."));
    render(<QuickAmountInput label="Price" itemLabel="Lux ALU" value={20} onSave={onSave} />);
    fireEvent.change(box(), { target: { value: '25' } });
    fireEvent.blur(box());
    expect(await screen.findByText("That product couldn't be changed from this account.")).toBeTruthy();
    expect(box().value).toBe('20.00');
  });
});
