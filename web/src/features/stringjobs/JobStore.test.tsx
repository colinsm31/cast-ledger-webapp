// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const main = { id: 'main', name: 'Main store' };
const east = { id: 'east', name: 'Eastside' };
let stores = [main, east];
vi.mock('../../app/StoreContext', () => ({ useStore: () => ({ store: stores[0], stores, hasSeveral: stores.length > 1 }) }));
const moveStringJob = vi.fn(async () => {});
vi.mock('../../lib/locations', () => ({ moveStringJob: (...args: unknown[]) => moveStringJob(...(args as [])) }));
const { JobStore } = await import('./JobStore');

const onMoved = vi.fn(async () => {});
const show = (status: 'entered' | 'complete', location_id = 'main', missingStrings: string[] = []) =>
  render(
    <JobStore job={{ id: 'j1', location_id, status }} disabled={false} missingStrings={missingStrings} onMoved={onMoved} />,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  stores = [main, east];
});

it('shows nothing while the shop has one store', () => {
  stores = [main];
  expect(show('entered').container.innerHTML).toBe('');
});

it('moves a waiting job to another store', async () => {
  show('entered');
  expect(screen.getByText('Main store')).toBeTruthy();
  fireEvent.click(screen.getByText('Move to Eastside'));
  await waitFor(() => expect(onMoved).toHaveBeenCalledOnce());
  expect(moveStringJob).toHaveBeenCalledWith('j1', 'east');
});

it('says why a move was refused', async () => {
  moveStringJob.mockRejectedValueOnce(new Error('Only a job that hasn\'t been strung yet can move'));
  show('entered');
  fireEvent.click(screen.getByText('Move to Eastside'));
  await screen.findByText(/hasn't been strung yet/);
  expect(onMoved).not.toHaveBeenCalled();
});

it('only names the store once the job is strung, even a closed one', () => {
  show('complete', 'gone');
  expect(screen.getByText('A closed store')).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
});

it('warns when the store has none of a waiting job\'s strings', () => {
  show('entered', 'east', ['Volkl Cyclone']);
  expect(screen.getByText('Eastside has no Volkl Cyclone available for this job.')).toBeTruthy();
  cleanup();
  show('complete', 'east', ['Volkl Cyclone']);
  expect(screen.queryByText(/available for this job/)).toBeNull();
});
