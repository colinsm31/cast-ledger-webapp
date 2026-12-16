// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ImportRowResult, ImportSummary } from '../../lib/imports';

const previewImport = vi.fn<(batchId: string) => Promise<ImportSummary>>();
const fetchImportRows = vi.fn<(batchId: string) => Promise<ImportRowResult[]>>();
vi.mock('../../lib/imports', async (importActual) => ({
  ...(await importActual<typeof import('../../lib/imports')>()),
  previewImport: (batchId: string) => previewImport(batchId),
  fetchImportRows: (batchId: string) => fetchImportRows(batchId),
}));

const { ImportPreview } = await import('./ImportPreview');
afterEach(cleanup);

const row = (name: string): ImportRowResult => ({ row_no: 1, kind: 'product', data: { name }, action: 'new', message: 'New product' });
const preview = (batchId: string) => (
  <ImportPreview batchId={batchId} busy={false} onPost={vi.fn()} onCancel={vi.fn()} onBack={vi.fn()} />
);

it('never shows one import’s rows while another is being checked, or after', async () => {
  let answerA: (summary: ImportSummary) => void = () => undefined;
  let answerB: (summary: ImportSummary) => void = () => undefined;
  previewImport.mockImplementation((id) => new Promise((resolve) => (id === 'a' ? (answerA = resolve) : (answerB = resolve))));
  fetchImportRows.mockImplementation(async (id) => [row(`Product ${id}`)]);

  const { rerender } = render(preview('a'));
  answerA({ new: 1, update: 0, skip: 0, error: 0 });
  expect(await screen.findByText('Product a')).toBeTruthy();

  rerender(preview('b'));
  expect(screen.queryByText('Product a')).toBeNull();
  expect(screen.queryByRole('button', { name: /Bring in/ })).toBeNull();

  // Back to A, whose check is slow; B's late answer is thrown away.
  rerender(preview('a'));
  answerB({ new: 1, update: 0, skip: 0, error: 0 });
  await Promise.resolve();
  answerA({ new: 1, update: 0, skip: 0, error: 0 });
  expect(await screen.findByText('Product a')).toBeTruthy();
  expect(screen.queryByText('Product b')).toBeNull();
});

it('says why a check failed, and checks again on request', async () => {
  previewImport.mockReset().mockRejectedValueOnce(new Error('timed out')).mockResolvedValue({ new: 1, update: 0, skip: 0, error: 0 });
  render(preview('c'));
  expect(await screen.findByText(/timed out/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /again|retry/i }));
  expect(await screen.findByText('Product c')).toBeTruthy();
});
