import { useEffect, useState } from 'react';
import { errorMessage } from '../../lib/errors';
import { isValidEmail } from '../../lib/notificationOptIn';
import { emailPurchaseOrder, poLabel, type PurchaseOrder } from '../../lib/purchaseOrders';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';

// Email the order to the vendor (admins). The address starts as the vendor's
// email and can be changed for this send. Emailing a draft marks it sent.
export function EmailPurchaseOrder({
  order,
  vendorEmail,
  unsavedChanges,
  onQueued,
}: {
  order: Pick<PurchaseOrder, 'id' | 'number' | 'status'>;
  vendorEmail: string;
  unsavedChanges: boolean;
  onQueued: () => void;
}) {
  const [to, setTo] = useState(vendorEmail);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The vendor list loads after the order: fill the address once it arrives.
  useEffect(() => {
    setTo((current) => current || vendorEmail);
  }, [vendorEmail]);

  async function send() {
    if (unsavedChanges) {
      setError('Save your changes first, so the email has them.');
      return;
    }
    if (!isValidEmail(to)) {
      setError('Enter the address to send it to, like orders@vendor.com.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await emailPurchaseOrder(order.id, to));
      onQueued();
    } catch (err) {
      setError(errorMessage(err));
    }
    setBusy(false);
  }

  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-700">Email {poLabel(order)} to the vendor</h2>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          aria-label="Send the order to"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="orders@vendor.com"
          className={inputClass}
        />
        <button
          onClick={() => void send()}
          disabled={busy}
          className="shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? 'Sending…' : order.status === 'draft' ? 'Email and mark sent' : 'Email again'}
        </button>
      </div>
      {!vendorEmail && <p className="text-xs text-slate-500">This vendor has no email saved; add one on the vendor&apos;s page.</p>}
      {notice && <p className="text-sm text-green-700">{notice}</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </section>
  );
}
