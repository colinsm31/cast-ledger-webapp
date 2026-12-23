// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let hasSeveral = true;
vi.mock('../../app/StoreContext', () => ({
  useStore: () => ({
    hasSeveral,
    stores: [{ id: 'main', name: 'Main store' }, { id: 'east', name: 'Eastside' }],
  }),
}));

const { ReportStoreContext, ReportStorePicker, useAllStoresReport, useReportStoreArgs } = await import('./reportStore');

function ShowArgs() {
  const args = useReportStoreArgs();
  const all = useAllStoresReport();
  return <p>{`${JSON.stringify(args)} ${all ? 'all' : 'one'}`}</p>;
}

afterEach(() => {
  cleanup();
  hasSeveral = true;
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
    hasSeveral = false;
    render(<ReportStorePicker value={null} onChange={() => {}} />);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('passes the chosen store to the report, or nothing for all stores', () => {
    render(
      <ReportStoreContext.Provider value="east">
        <ShowArgs />
      </ReportStoreContext.Provider>,
    );
    expect(screen.getByText('{"p_location_id":"east"} one')).toBeTruthy();
    cleanup();
    render(
      <ReportStoreContext.Provider value={null}>
        <ShowArgs />
      </ReportStoreContext.Provider>,
    );
    expect(screen.getByText('{} all')).toBeTruthy();
  });
});
