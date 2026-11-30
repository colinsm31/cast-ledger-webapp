import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBack } from '../../app/BackContext';
import { LoadError } from '../../components/LoadError';
import { Spinner } from '../../components/Spinner';
import { fetchCategoryOptions, type CategoryOption } from '../../lib/categoryNames';
import { errorMessage } from '../../lib/errors';
import { fetchAllRows } from '../../lib/paging';
import { brandsInCategories, type ProductBrandRow } from '../../lib/stockCountArea';
import { brandLabel, NO_BRAND, STOCK_COUNT_NOTE_MAX, STOCK_COUNTS_PATH, startStockCount } from '../../lib/stockCounts';

type Area = 'whole' | 'part';

// Start a count of the whole store, or of some categories and/or brands.
export function StartStockCountPage() {
  useBack(STOCK_COUNTS_PATH);
  const navigate = useNavigate();
  const [categories, setCategories] = useState<CategoryOption[] | null>(null);
  const [products, setProducts] = useState<ProductBrandRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [area, setArea] = useState<Area>('whole');
  const [chosenCategories, setChosenCategories] = useState<string[]>([]);
  const [chosenBrands, setChosenBrands] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    void (async () => {
      try {
        const [loadedCategories, loadedProducts] = await Promise.all([
          fetchCategoryOptions(),
          fetchAllRows<ProductBrandRow>('products', 'category_id, brand', 'id'),
        ]);
        if (!active) return;
        setCategories(loadedCategories);
        setProducts(loadedProducts);
      } catch (err) {
        if (active) setLoadError(errorMessage(err));
      }
    })();
    return () => {
      active = false;
    };
  }, [attempt]);

  const brands = useMemo(() => brandsInCategories(products, chosenCategories), [products, chosenCategories]);

  if (loadError) return <LoadError message={loadError} onRetry={() => setAttempt((value) => value + 1)} />;
  if (!categories) return <Spinner label="Loading categories…" />;

  function toggle(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  }

  async function start() {
    setError(null);
    if (note.trim().length > STOCK_COUNT_NOTE_MAX) {
      setError(`Note: keep it to ${STOCK_COUNT_NOTE_MAX} characters.`);
      return;
    }
    if (area === 'part' && chosenCategories.length === 0 && chosenBrands.length === 0) {
      setError('Choose at least one category or brand, or count the whole store.');
      return;
    }
    setBusy(true);
    try {
      // Brands no longer offered (a category was unticked) are left out.
      const keptBrands = chosenBrands.filter((brand) => brands.includes(brand));
      const id =
        area === 'whole' ? await startStockCount([], [], note) : await startStockCount(chosenCategories, keptBrands, note);
      navigate(`/stock-counts/${id}`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Start a stock count</h1>

      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="radio" name="area" checked={area === 'whole'} onChange={() => setArea('whole')} />
          The whole store
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="radio" name="area" checked={area === 'part'} onChange={() => setArea('part')} />
          Part of the store: some categories and/or brands
        </label>
      </div>

      {area === 'part' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="rounded-xl border border-slate-200 bg-white p-4">
            <legend className="px-1 text-sm font-semibold text-slate-700">Categories (none ticked = all)</legend>
            <div className="mt-1 space-y-1">
              {categories.map((category) => (
                <label key={category.id} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={chosenCategories.includes(category.id)}
                    onChange={() => setChosenCategories((current) => toggle(current, category.id))}
                  />
                  {category.name}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="rounded-xl border border-slate-200 bg-white p-4">
            <legend className="px-1 text-sm font-semibold text-slate-700">Brands (none ticked = all)</legend>
            <div className="mt-1 max-h-80 space-y-1 overflow-y-auto">
              {brands.length === 0 && <p className="text-sm text-slate-500">No products in those categories.</p>}
              {brands.map((brand) => (
                <label key={brand || NO_BRAND} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={chosenBrands.includes(brand)}
                    onChange={() => setChosenBrands((current) => toggle(current, brand))}
                  />
                  {brandLabel(brand)}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      )}

      <label className="block text-sm text-slate-700">
        Note (optional)
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        onClick={() => void start()}
        disabled={busy}
        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {busy ? 'Starting…' : 'Start counting'}
      </button>
    </div>
  );
}
