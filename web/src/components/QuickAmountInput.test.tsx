// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuickAmountInput } from './QuickAmountInput';
import { DialogProvider } from './Dialog';
import type { ReactElement } from 'react';
import { parseQuickAmount } from '../lib/quickAmount';

// jsdom's window never has focus; the page normally does.
beforeEach(() => {
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const renderBox = (ui: ReactElement) => render(<DialogProvider>{ui}</DialogProvider>);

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
    renderBox(<QuickAmountInput label="Price" itemLabel="Lux ALU" value={20} onSave={onSave} />);
    expect(box().value).toBe('20.00');
    fireEvent.change(box(), { target: { value: '22' } });
    fireEvent.keyDown(box(), { key: 'Enter' });
    fireEvent.blur(box());
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(22));
    expect(await screen.findByText('✓ saved')).toBeTruthy();
  });

  it('puts the saved amount back on Esc, without saving', () => {
    const onSave = vi.fn();
    renderBox(<QuickAmountInput label="Price" itemLabel="Lux ALU" value={20} onSave={onSave} />);
    fireEvent.change(box(), { target: { value: '99' } });
    fireEvent.keyDown(box(), { key: 'Escape' });
    fireEvent.blur(box());
    expect(box().value).toBe('20.00');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows why a typed amount is refused and goes back to the saved one', () => {
    const onSave = vi.fn();
    renderBox(<QuickAmountInput label="Price" itemLabel="Lux ALU" value={20} onSave={onSave} />);
    fireEvent.change(box(), { target: { value: '-3' } });
    fireEvent.blur(box());
    expect(screen.getByText("Price can't be negative.")).toBeTruthy();
    expect(box().value).toBe('20.00');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('doesn\'t save a half-typed amount when the window loses focus', () => {
    const onSave = vi.fn();
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    renderBox(<QuickAmountInput label="Price" itemLabel="Lux ALU" value={20} onSave={onSave} />);
    fireEvent.change(box(), { target: { value: '2' } });
    fireEvent.blur(box());
    expect(onSave).not.toHaveBeenCalled();
    expect(box().value).toBe('2');
  });

  it('asks before clearing an amount, and keeps it if told to', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderBox(<QuickAmountInput label="Price" itemLabel="Lux ALU" value={20} onSave={onSave} />);
    fireEvent.change(box(), { target: { value: '' } });
    fireEvent.blur(box());
    fireEvent.click(await screen.findByRole('button', { name: 'Keep it' }));
    await waitFor(() => expect(box().value).toBe('20.00'));
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(box(), { target: { value: '' } });
    fireEvent.blur(box());
    fireEvent.click(await screen.findByRole('button', { name: 'Clear it' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(null));
  });

  it('shows why a save failed and goes back to the saved amount', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error("That product couldn't be changed from this account."));
    renderBox(<QuickAmountInput label="Price" itemLabel="Lux ALU" value={20} onSave={onSave} />);
    fireEvent.change(box(), { target: { value: '25' } });
    fireEvent.blur(box());
    expect(await screen.findByText("That product couldn't be changed from this account.")).toBeTruthy();
    expect(box().value).toBe('20.00');
  });
});
