import { afterEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('./supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));
const sendQueuedMessagesQuietly = vi.fn();
vi.mock('./sendNotifications', () => ({
  sendQueuedMessagesQuietly: (...args: unknown[]) => sendQueuedMessagesQuietly(...args),
}));

const { emailPurchaseOrder } = await import('./purchaseOrders');
const { notificationKindLabel } = await import('./notifications');

afterEach(() => vi.clearAllMocks());

describe('emailPurchaseOrder', () => {
  it('queues the order to the trimmed address, then sends that one email', async () => {
    rpc.mockResolvedValue({ data: 'n-1', error: null });
    sendQueuedMessagesQuietly.mockResolvedValue('Purchase order sent.');
    await expect(emailPurchaseOrder('po-1', ' orders@vendor.test ')).resolves.toBe('Purchase order sent.');
    expect(rpc).toHaveBeenCalledWith('queue_purchase_order_email', { p_po_id: 'po-1', p_to: 'orders@vendor.test' });
    expect(sendQueuedMessagesQuietly).toHaveBeenCalledWith({ notificationId: 'n-1' }, 'Purchase order email');
  });

  it('throws when the database refuses, without sending', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'PO-1001 is cancelled; it can’t be emailed' } });
    await expect(emailPurchaseOrder('po-1', 'orders@vendor.test')).rejects.toMatchObject({
      message: 'PO-1001 is cancelled; it can’t be emailed',
    });
    expect(sendQueuedMessagesQuietly).not.toHaveBeenCalled();
  });
});

describe('notificationKindLabel', () => {
  it('names purchase order emails in the message log', () => {
    expect(notificationKindLabel('purchase_order')).toBe('Purchase order');
  });
});
