import { useSearchParams } from 'react-router-dom';
import { useBack } from '../../app/BackContext';
import { TabButton } from '../../components/TabButton';
import { VendorsList } from './VendorsList';

// Purchasing: vendors, and (as they're added) purchase orders and reorder
// suggestions. The open tab is kept in the address so Back returns to it.

const PurchasingTabs = {
  vendors: 'vendors',
} as const;

export function PurchasingPage() {
  useBack('/');
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') ?? PurchasingTabs.vendors;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">Purchasing</h1>
      <div className="flex flex-wrap gap-2 border-b border-slate-200">
        <TabButton
          active={tab === PurchasingTabs.vendors}
          onClick={() => setSearchParams({ tab: PurchasingTabs.vendors }, { replace: true })}
        >
          Vendors
        </TabButton>
      </div>
      {tab === PurchasingTabs.vendors && <VendorsList />}
    </div>
  );
}
