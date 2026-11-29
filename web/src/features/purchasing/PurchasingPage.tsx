import { useSearchParams } from 'react-router-dom';
import { useBack } from '../../app/BackContext';
import { useAuth } from '../../auth/AuthContext';
import { TabButton } from '../../components/TabButton';
import { PurchaseOrdersList } from './PurchaseOrdersList';
import { ReorderSuggestions } from './ReorderSuggestions';
import { VendorsList } from './VendorsList';

// Purchasing: purchase orders (everyone: staff receive against them) and, for
// admins, reorder suggestions and vendors. The open tab is kept in the address so Back returns to it.

interface PurchasingTab {
  key: string;
  label: string;
  adminOnly: boolean;
}

const TABS: PurchasingTab[] = [
  { key: 'orders', label: 'Purchase orders', adminOnly: false },
  { key: 'reorder', label: 'Reorder', adminOnly: true },
  { key: 'vendors', label: 'Vendors', adminOnly: true },
];

export function PurchasingPage() {
  useBack('/');
  const { isAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabs = TABS.filter((tab) => isAdmin || !tab.adminOnly);
  const current = tabs.find((tab) => tab.key === searchParams.get('tab')) ?? tabs[0];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">Purchasing</h1>
      {tabs.length > 1 && (
        <div className="flex flex-wrap gap-2 border-b border-slate-200">
          {tabs.map((tab) => (
            <TabButton
              key={tab.key}
              active={tab.key === current.key}
              onClick={() => setSearchParams({ tab: tab.key }, { replace: true })}
            >
              {tab.label}
            </TabButton>
          ))}
        </div>
      )}
      {current.key === 'orders' && <PurchaseOrdersList />}
      {current.key === 'reorder' && <ReorderSuggestions />}
      {current.key === 'vendors' && <VendorsList />}
    </div>
  );
}
