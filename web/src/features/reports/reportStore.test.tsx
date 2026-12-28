// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const main = { id: 'main', name: 'Main store', is_active: true };
const east = { id: 'east', name: 'Eastside', is_active: true };
let allStores = [main, east];
vi.mock('../../app/StoreContext', () => ({ useStore: () => ({ allStores }) }));

const { ReportStoreContext, ReportStorePicker, useAllStoresReport, useReportFileName, useReportStoreArgs } = await import('./reportStore');

function ShowArgs() {
  const args = useReportStoreArgs();
  const all = useAllStoresReport();
  const fileName = useReportFileName();
  return (
    <>
      <p>{`${JSON.stringify(args)} ${all ? 'all' : 'one'}`}</p>
      <p>{fileName('sales')}</p>
    </>
  );
}

afterEach(() => {
  cleanup();
  allStores = [main, east];
});

describe('the reports’ store choice (0164)', () => {
  it('offers each store and all stores together', () => {
    const onChange = vi.fn();
    render(<ReportStorePicker value="main" onChange={onChange} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Store' }), { target: { value: 'all' } });
    expect(onChange).toHaveBeenLastCalledWith(null);
    fireEvent.change(screen.getByRole('combobox', { name: 'Store' }), { target: { value: 'east' } });
    expect(onChange).toHaveBeenLastCalledWith('east');
  });

  it('is hidden with one store', () => {
    allStores = [main];
    render(<ReportStorePicker value={null} onChange={() => {}} />);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('still offers a closed store, even when one store is left', () => {
    allStores = [main, { ...east, is_active: false }];
    render(<ReportStorePicker value="main" onChange={() => {}} />);
    expect(screen.getByRole('option', { name: 'Eastside (closed)' })).toBeTruthy();
  });

  it('passes the chosen store to the report, or nothing for all stores', () => {
    render(
      <ReportStoreContext.Provider value="east">
        <ShowArgs />
      </ReportStoreContext.Provider>,
    );
    expect(screen.getByText('{"p_location_id":"east"} one')).toBeTruthy();
    expect(screen.getByText('sales Eastside')).toBeTruthy();
    cleanup();
    render(
      <ReportStoreContext.Provider value={null}>
        <ShowArgs />
      </ReportStoreContext.Provider>,
    );
    expect(screen.getByText('{} all')).toBeTruthy();
    expect(screen.getByText('sales all stores')).toBeTruthy();
    cleanup();
    allStores = [main];
    render(<ShowArgs />);
    expect(screen.getByText('sales')).toBeTruthy();
  });
});
