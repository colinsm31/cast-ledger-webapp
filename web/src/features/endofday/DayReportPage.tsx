import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useStore } from '../../app/StoreContext';
import { useAuth } from '../../auth/AuthContext';
import { LoadError } from '../../components/LoadError';
import { PrintToolbar, usePrintLayout } from '../../components/PrintToolbar';
import { Spinner } from '../../components/Spinner';
import { fetchPrintableDayReport, type DayClose } from '../../lib/dayCloses';
import { fetchDayReport, shopToday, type DayReport } from '../../lib/dayReport';
import { errorMessage } from '../../lib/errors';
import { useLatestRequest } from '../../lib/latestRequest';
import { parseLocalDate } from '../../lib/reportPeriod';
import { useSettings } from '../../lib/settings';
import { DayReportView } from './DayReportView';

// A business day's report, ready to print: the Z report saved when the day
// was closed, or the day so far (X). Outside the app's frame, like a receipt,
// so only the report prints. `?stores=all` adds every store's figures together;
// each store closes its own day, so that one is never a Z report.
export function DayReportPage() {
  const { day } = useParams<{ day: string }>();
  const [searchParams] = useSearchParams();
  const { store, hasSeveral } = useStore();
  const { isAdmin } = useAuth();
  // Every store together is an admin's view (0157).
  const allStores = hasSeveral && isAdmin && searchParams.get('stores') === 'all';
  const { settings } = useSettings();
  const { layout, choose, print } = usePrintLayout();
  const [report, setReport] = useState<DayReport | null>(null);
  const [close, setClose] = useState<DayClose | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadCount, setLoadCount] = useState(0);
  const startRequest = useLatestRequest();

  useEffect(() => {
    if (!day) return;
    const isLatest = startRequest();
    setError(null);
    if (!parseLocalDate(day)) {
      setError(`"${day}" isn't a day. Choose one on the End of Day screen.`);
      return;
    }
    const loading = allStores
      ? fetchDayReport(day, null).then((combined) => ({ report: combined, close: null }))
      : fetchPrintableDayReport(day);
    loading.then(
      (loaded) => {
        if (!isLatest()) return;
        setClose(loaded.close);
        setReport(loaded.report);
      },
      (err: unknown) => {
        if (isLatest()) setError(errorMessage(err));
      },
    );
  }, [day, allStores, loadCount, startRequest]);

  return (
    <div className="min-h-screen bg-slate-100 p-4 print:bg-white print:p-0">
      <PrintToolbar
        backTo="/end-of-day"
        backLabel="Back to end of day"
        layout={layout}
        onChoose={choose}
        onPrint={print}
        canPrint={Boolean(report)}
      />
      {error ? (
        <div className="mx-auto max-w-2xl">
          <LoadError message={error} onRetry={() => setLoadCount((count) => count + 1)} />
        </div>
      ) : report ? (
        <div className="bg-white p-4 shadow print:p-0 print:shadow-none">
          <DayReportView
            report={report}
            layout={layout}
            shopName={settings?.shop_name ?? null}
            storeName={allStores ? 'All stores together' : hasSeveral ? store?.name : null}
            isCombined={allStores}
            closedBy={close?.closed_by}
            closedAt={close?.closed_at}
            isToday={!settings?.time_zone || day === shopToday(settings.time_zone)}
          />
        </div>
      ) : (
        <Spinner label="Loading the daily report…" />
      )}
    </div>
  );
}
