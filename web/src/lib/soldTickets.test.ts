// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isTicketSold, markTicketSold, onTicketSoldElsewhere } from './soldTickets';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it('remembers the tickets rung up on this device, dropping the oldest', () => {
  for (let n = 0; n < 60; n += 1) markTicketSold(`sale-${n}`);
  expect(isTicketSold('sale-59')).toBe(true);
  expect(isTicketSold('sale-10')).toBe(true);
  expect(isTicketSold('sale-9')).toBe(false);
});

it('tells other tabs, until told to stop', () => {
  const sold = vi.fn();
  const stop = onTicketSoldElsewhere(sold);
  window.dispatchEvent(new StorageEvent('storage', { key: 'other' }));
  expect(sold).not.toHaveBeenCalled();
  window.dispatchEvent(new StorageEvent('storage', { key: 'acestock.soldTickets' }));
  stop();
  window.dispatchEvent(new StorageEvent('storage', { key: 'acestock.soldTickets' }));
  expect(sold).toHaveBeenCalledOnce();
});

it('copes with unreadable or blocked storage', () => {
  localStorage.setItem('acestock.soldTickets', '{not json');
  expect(isTicketSold('sale-1')).toBe(false);
  for (const method of ['getItem', 'setItem'] as const) {
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new Error('blocked');
    });
  }
  expect(() => markTicketSold('sale-1')).not.toThrow();
  expect(isTicketSold('sale-1')).toBe(false);
});
