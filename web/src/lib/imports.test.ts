import { describe, expect, it, vi } from 'vitest';

const inserts: { table: string; rows: unknown }[] = [];
const updates: unknown[] = [];
let updatedRows: unknown[] = [];
let insertError: { table: string; error: Error } | null = null;
const rpc = vi.fn(async (_name: string, _args: unknown) => ({ data: { new: 2, update: 0, skip: 0, error: 0 }, error: null }));
let categoryRows: unknown[] = [];
vi.mock('./supabase', () => ({
  supabase: {
    from: (table: string) => ({
      insert: async (rows: unknown) => {
        inserts.push({ table, rows });
        return { error: insertError?.table === table ? insertError.error : null };
      },
      select: () => ({ order: () => ({ order: async () => ({ data: categoryRows, error: null }) }) }),
      update: (changes: unknown) => {
        updates.push(changes);
        const chain = { eq: () => chain, select: async () => ({ data: updatedRows, error: null }) };
        return chain;
      },
    }),
    rpc: (name: string, args: unknown) => rpc(name, args),
  },
}));

const { IMPORT_CHUNK_SIZE, fetchImportCategories, importBatchLabel, saveMapping, stageImport, summaryText } = await import('./imports');

describe('stageImport', () => {
  it('adds the batch, sends rows in pieces, then checks them', async () => {
    const rows = Array.from({ length: IMPORT_CHUNK_SIZE + 3 }, (_, i) => ({ rowNo: i + 1, data: { name: `P${i}` } }));
    const result = await stageImport({
      source: 'Generic CSV', fileName: 'a.csv', kind: 'product',
      newCategories: [{ name: 'Bags', serialized: false }], newAttributes: [], rows,
    });
    expect(inserts.map((i) => i.table)).toEqual(['import_batches', 'import_rows', 'import_rows']);
    expect(inserts[0].rows).toMatchObject({ id: result.batchId, source: 'Generic CSV', file_name: 'a.csv', row_count: IMPORT_CHUNK_SIZE + 3 });
    expect((inserts[1].rows as unknown[]).length).toBe(IMPORT_CHUNK_SIZE);
    expect((inserts[2].rows as { row_no: number; kind: string }[])[2]).toMatchObject({ row_no: IMPORT_CHUNK_SIZE + 3, kind: 'product' });
    expect(rpc).toHaveBeenCalledWith('preview_import', { p_batch_id: result.batchId });
    expect(result.summary.new).toBe(2);
    expect(inserts[0].rows).not.toHaveProperty('location_id');
  });

  it('names the store the stock goes to when one is chosen (0163)', async () => {
    inserts.length = 0;
    await stageImport({
      source: 'Generic CSV', fileName: 'a.csv', kind: 'product', newCategories: [], newAttributes: [],
      rows: [{ rowNo: 1, data: { name: 'P' } }], locationId: 'east',
    });
    expect(inserts[0].rows).toMatchObject({ location_id: 'east' });
  });
});

describe('stageImport when something fails', () => {
  const input = {
    source: 'Generic CSV', fileName: 'a.csv', kind: 'product' as const, newCategories: [], newAttributes: [],
    rows: [{ rowNo: 1, data: { name: 'P' } }],
  };
  it('cancels the batch when its rows don’t arrive', async () => {
    rpc.mockClear();
    insertError = { table: 'import_rows', error: new Error('network down') };
    await expect(stageImport(input)).rejects.toThrow('network down');
    insertError = null;
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['cancel_import']);
  });
  it('cancels it when the check fails, and says why the check failed', async () => {
    rpc.mockClear();
    rpc.mockRejectedValueOnce(new Error('timed out')).mockRejectedValueOnce(new Error('cancel failed too'));
    await expect(stageImport(input)).rejects.toThrow('timed out');
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(['preview_import', 'cancel_import']);
  });
});

describe('saveMapping', () => {
  const mapping = { kind: 'product' } as never;
  it('updates choices already saved for the layout', async () => {
    inserts.length = 0;
    updatedRows = [{ id: 'm1' }];
    await saveMapping('AdvantageServer', 'a|b', mapping);
    expect(updates.at(-1)).toEqual({ mapping });
    expect(inserts).toEqual([]);
  });
  it('adds them the first time', async () => {
    updatedRows = [];
    await saveMapping('AdvantageServer', 'a|b', mapping);
    expect(inserts).toEqual([{ table: 'import_mappings', rows: { source: 'AdvantageServer', headers_key: 'a|b', mapping } }]);
  });
});

describe('fetchImportCategories', () => {
  it('orders each category’s fields and keeps only text dropdown choices', async () => {
    categoryRows = [{
      name: 'Strings', serialized_default: false,
      attribute_defs: [
        { name: 'color', value_type: 'text', required: false, enum_values: null, sort_order: 2 },
        { name: 'gauge', value_type: 'enum', required: false, enum_values: ['16', 17, '17'], sort_order: 1 },
      ],
    }];
    expect(await fetchImportCategories()).toEqual([{
      name: 'Strings', serialized: false,
      fields: [
        { name: 'gauge', value_type: 'enum', required: false, options: ['16', '17'] },
        { name: 'color', value_type: 'text', required: false, options: [] },
      ],
    }]);
  });
});

describe('labels', () => {
  it('names a batch and sums up its rows', () => {
    expect(importBatchLabel({ number: 1001 })).toBe('IMP-1001');
    expect(summaryText({ new: 3, update: 1, skip: 2, error: 0 })).toBe('3 new · 1 to update · 2 already here');
    expect(summaryText({ new: 0, update: 0, skip: 0, error: 0 })).toBe('No rows');
  });
});
