import { useEffect, useState } from 'react';
import { errorMessage } from '../../lib/errors';
import { searchOrderableProducts, productLabel, type OrderableProduct } from '../../lib/purchaseOrders';

const inputClass =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500';

// A search box that adds a product to the order. Products usually ordered from
// this order's vendor are listed first.
export function PoProductSearch({
  vendorId,
  onPick,
}: {
  vendorId: string;
  onPick: (product: OrderableProduct) => void;
}) {
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<OrderableProduct[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const typed = term.trim();
    if (!typed) {
      setResults([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const handle = setTimeout(async () => {
      try {
        const found = await searchOrderableProducts(typed);
        if (!active) return;
        setResults([...found].sort((a, b) => Number(b.vendor_id === vendorId) - Number(a.vendor_id === vendorId)));
        setError(null);
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
      if (active) setSearching(false);
    }, 200);
    return () => {
      active = false;
      clearTimeout(handle);
    };
  }, [term, vendorId]);

  return (
    <div className="space-y-1">
      <input
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Add a product: type a brand, name, SKU or UPC"
        aria-label="Add a product"
        className={inputClass}
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      {term.trim() && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {results.map((product) => (
            <li key={product.id}>
              <button
                onClick={() => {
                  onPick(product);
                  setTerm('');
                }}
                className="flex w-full justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <span className="text-slate-900">{productLabel(product)}</span>
                <span className="text-slate-500">
                  {product.vendor_id === vendorId ? 'this vendor' : ''}
                  {product.vendor_sku && product.vendor_id === vendorId ? ` · ${product.vendor_sku}` : ''}
                </span>
              </button>
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-3 py-2 text-sm text-slate-500">{searching ? 'Searching…' : 'No matching products.'}</li>
          )}
        </ul>
      )}
    </div>
  );
}
