import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useMatch } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { SignInPage } from './auth/SignInPage';
import { PendingApprovalPage } from './auth/PendingApprovalPage';
import { ReceiptPage } from './features/sales/ReceiptPage';
import { JobTagPage } from './features/stringjobs/JobTagPage';
import { UnitLabelsPage } from './features/products/UnitLabelsPage';
import { DemosPage } from './features/demos/DemosPage';
import { AppShell } from './app/AppShell';
import { StoreProvider } from './app/StoreContext';
import { Spinner } from './components/Spinner';
import { EmptyState } from './components/EmptyState';
import { DialogProvider } from './components/Dialog';
import { BackProvider } from './app/BackContext';
import { isSupabaseConfigured } from './lib/supabase';
import { HomePage } from './features/home/HomePage';
import { NewSalePage } from './features/sales/NewSalePage';
import { SalesListPage } from './features/sales/SalesListPage';
import { ReportsPage } from './features/reports/ReportsPage';
import { DrawerPage } from './features/drawer/DrawerPage';
import { EndOfDayPage } from './features/endofday/EndOfDayPage';
import { DayReportPage } from './features/endofday/DayReportPage';
import { SaleDetailPage } from './features/sales/SaleDetailPage';
import { ExchangePage } from './features/sales/ExchangePage';
import { RefundPage } from './features/sales/RefundPage';
import { GiftCardLookupPage } from './features/sales/GiftCardLookupPage';
import { UsersPage } from './features/admin/UsersPage';
import { AccountPage } from './features/account/AccountPage';
import { SettingsPage } from './features/admin/SettingsPage';
import { SettingsLayout } from './features/admin/SettingsLayout';
import { CategoriesPage } from './features/categories/CategoriesPage';
import { CategoryDetailPage } from './features/categories/CategoryDetailPage';
import { ProductsListPage } from './features/products/ProductsListPage';
import { ProductFormPage } from './features/products/ProductFormPage';
import { ProductDetailPage } from './features/products/ProductDetailPage';
import { CustomersListPage } from './features/customers/CustomersListPage';
import { CreateCustomerPage } from './features/customers/CreateCustomerPage';
import { CustomerDetailPage } from './features/customers/CustomerDetailPage';
import { NewStringJobPage } from './features/customers/NewStringJobPage';
import { StringJobsPage } from './features/stringjobs/StringJobsPage';
import { StringJobDetailPage } from './features/stringjobs/StringJobDetailPage';
import { PurchasingPage } from './features/purchasing/PurchasingPage';
import { VendorPage } from './features/purchasing/VendorPage';
import { PurchaseOrderPage } from './features/purchasing/PurchaseOrderPage';
import { ReceivePurchaseOrderPage } from './features/purchasing/ReceivePurchaseOrderPage';
import { PurchaseOrderPrintPage } from './features/purchasing/PurchaseOrderPrintPage';
import { StockCountsPage } from './features/stockcounts/StockCountsPage';
import { StartStockCountPage } from './features/stockcounts/StartStockCountPage';
import { StockCountPage } from './features/stockcounts/StockCountPage';
import { ReviewStockCountPage } from './features/stockcounts/ReviewStockCountPage';
import { TransfersPage } from './features/transfers/TransfersPage';
import { TransferPage } from './features/transfers/TransferPage';
import { TransferPrintPage } from './features/transfers/TransferPrintPage';
import { JobStatusPage } from './features/status/JobStatusPage';
import { GroupsPage } from './features/groups/GroupsPage';
import { GroupPage } from './features/groups/GroupPage';
import { SetupPage } from './features/setup/SetupPage';
import { ImportPage } from './features/import/ImportPage';

function SetupNeeded() {
  return (
    <div className="min-h-screen flex items-center justify-center p-6 text-center">
      <div className="max-w-md space-y-2">
        <h1 className="text-xl font-bold text-slate-900">Setup needed</h1>
        <p className="text-sm text-slate-600">
          Copy <code className="bg-slate-100 px-1 rounded">.env.example</code> to{' '}
          <code className="bg-slate-100 px-1 rounded">.env.local</code> and fill in your
          Supabase URL and anon key, then restart the dev server.
        </p>
      </div>
    </div>
  );
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const { session, role, isAdmin } = useAuth();
  // Wait for the role to load before deciding.
  if (session && role === null) return <Spinner label="Loading…" />;
  // Explain rather than redirect: an admin who loses access mid-edit (e.g. a
  // settings save that saved nothing) should see why the page closed.
  if (!isAdmin) {
    return (
      <EmptyState
        title="Admin access needed"
        message="Only admins can use this page. Anything not yet saved here wasn't saved."
        action={
          <Link to="/" className="text-sm font-medium text-blue-600 hover:underline">
            Go to the home page
          </Link>
        }
      />
    );
  }
  return <>{children}</>;
}

function Gate() {
  const { loading, session, role, isStaff } = useAuth();
  if (loading) return <Spinner label="Loading…" />;
  if (!session) return <SignInPage />;
  // Wait for the role, then keep unapproved accounts out of the app entirely.
  if (role === null) return <Spinner label="Loading…" />;
  if (!isStaff) return <PendingApprovalPage />;

  return (
    <StoreProvider>
      <Routes>
        {/* Outside the app's frame, so only the receipt prints. */}
        <Route path="/sales/:saleId/receipt" element={<ReceiptPage />} />
        <Route path="/string-jobs/:jobId/tag" element={<JobTagPage />} />
        <Route path="/units/labels" element={<UnitLabelsPage />} />
        <Route path="/end-of-day/:day/report" element={<DayReportPage />} />
        <Route path="/purchase-orders/:poId/print" element={<PurchaseOrderPrintPage />} />
        <Route path="/transfers/:transferId/print" element={<TransferPrintPage />} />
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          {/* Retail screens — filled in over the next build steps. */}
          <Route path="/products" element={<ProductsListPage />} />
          <Route path="/products/new" element={<ProductFormPage />} />
          <Route path="/products/:productId" element={<ProductDetailPage />} />
          <Route path="/products/:productId/edit" element={<ProductFormPage />} />
          <Route path="/sales" element={<SalesListPage />} />
          <Route path="/sales/new" element={<NewSalePage />} />
          <Route path="/sales/:saleId" element={<SaleDetailPage />} />
          <Route path="/sales/:saleId/refund" element={<RefundPage />} />
          <Route path="/sales/:saleId/exchange" element={<ExchangePage />} />
          <Route path="/gift-cards" element={<GiftCardLookupPage />} />
          <Route path="/demos" element={<DemosPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/drawer" element={<DrawerPage />} />
          <Route path="/end-of-day" element={<EndOfDayPage />} />
          <Route path="/reports" element={<RequireAdmin><ReportsPage /></RequireAdmin>} />
          <Route path="/purchasing" element={<PurchasingPage />} />
          <Route path="/purchase-orders/new" element={<RequireAdmin><PurchaseOrderPage /></RequireAdmin>} />
          <Route path="/purchase-orders/:poId" element={<PurchaseOrderPage />} />
          <Route path="/purchase-orders/:poId/receive" element={<ReceivePurchaseOrderPage />} />
          <Route path="/stock-counts" element={<StockCountsPage />} />
          <Route path="/stock-counts/new" element={<StartStockCountPage />} />
          <Route path="/stock-counts/:countId" element={<StockCountPage />} />
          <Route path="/transfers" element={<TransfersPage />} />
          <Route path="/transfers/new" element={<TransferPage />} />
          <Route path="/transfers/:transferId" element={<TransferPage />} />
          <Route path="/stock-counts/:countId/review" element={<RequireAdmin><ReviewStockCountPage /></RequireAdmin>} />
          <Route path="/vendors/new" element={<RequireAdmin><VendorPage /></RequireAdmin>} />
          <Route path="/vendors/:vendorId" element={<RequireAdmin><VendorPage /></RequireAdmin>} />
          <Route element={<RequireAdmin><SettingsLayout /></RequireAdmin>}>
            <Route path="/setup" element={<SetupPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/categories" element={<CategoriesPage />} />
            <Route path="/categories/:categoryId" element={<CategoryDetailPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/groups" element={<GroupsPage />} />
            <Route path="/groups/:groupId" element={<GroupPage />} />
            <Route path="/import" element={<ImportPage />} />
          </Route>
          <Route path="/customers" element={<CustomersListPage />} />
          <Route path="/customers/new" element={<CreateCustomerPage />} />
          <Route path="/customers/:customerId" element={<CustomerDetailPage />} />
          <Route path="/customers/:customerId/rackets/:racketId/restring" element={<NewStringJobPage />} />
          <Route path="/string-jobs" element={<Navigate to="/string-jobs/open" replace />} />
          <Route path="/string-jobs/open" element={<StringJobsPage status="entered" title="Open Re-Strings" />} />
          <Route path="/string-jobs/completed" element={<StringJobsPage status="complete" title="Completed Re-Strings" />} />
          <Route path="/string-jobs/:jobId" element={<StringJobDetailPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </StoreProvider>
  );
}

export default function App() {
  if (!isSupabaseConfigured) return <SetupNeeded />;
  return (
    <BrowserRouter>
      <Root />
    </BrowserRouter>
  );
}

// A customer's job status link (0135) opens without signing in, and without
// loading the staff app's session at all.
function Root() {
  const statusLink = useMatch('/status/:token');
  if (statusLink?.params.token) return <JobStatusPage token={statusLink.params.token} />;
  return (
    <AuthProvider>
      <DialogProvider>
        <BackProvider>
          <Gate />
        </BackProvider>
      </DialogProvider>
    </AuthProvider>
  );
}
