// Talking to the database about imports (6E, 0142–0145): the shop's
// categories and fields to map onto, saved column choices, and staging,
// checking, posting and cancelling a batch.

import { supabase } from './supabase';
import { fetchAllPages } from './paging';
import type { AttributeValueType } from '../types/domain';
import type { ImportKind, ImportMapping, ImportRowData, NewAttribute, NewCategory } from './importMapping';

export interface ImportCategoryField {
  name: string;
  value_type: AttributeValueType;
  required: boolean;
  /** The dropdown's choices; empty for other kinds of field. */
  options: string[];
}

export interface ImportCategory {
  name: string;
  serialized: boolean;
  fields: ImportCategoryField[];
}

export type ImportAction = 'new' | 'update' | 'skip' | 'error';
export type ImportSummary = Record<ImportAction, number>;

export interface ImportBatch {
  id: string;
  number: number;
  source: string;
  file_name: string | null;
  status: 'staged' | 'posted' | 'cancelled';
  summary: ImportSummary | null;
  created_at: string;
  posted_at: string | null;
}

export interface ImportRowResult {
  row_no: number;
  kind: ImportKind;
  data: ImportRowData;
  action: ImportAction | null;
  message: string | null;
}

/** Rows are sent in pieces this size, so a big file never makes one huge request. */
export const IMPORT_CHUNK_SIZE = 500;

export function importBatchLabel(batch: Pick<ImportBatch, 'number'>): string {
  return `IMP-${batch.number}`;
}

interface CategoryRow {
  name: string;
  serialized_default: boolean;
  attribute_defs: { name: string; value_type: AttributeValueType; required: boolean; enum_values: unknown; sort_order: number }[];
}

/** The shop's categories with their fields, in the shop's order. */
export async function fetchImportCategories(): Promise<ImportCategory[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('name, serialized_default, attribute_defs(name, value_type, required, enum_values, sort_order)')
    .order('sort_order')
    .order('name');
  if (error) throw error;
  return ((data ?? []) as CategoryRow[]).map((row) => ({
    name: row.name,
    serialized: row.serialized_default,
    fields: [...(row.attribute_defs ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((def) => ({
        name: def.name,
        value_type: def.value_type,
        required: def.required,
        options: Array.isArray(def.enum_values)
          ? def.enum_values.filter((v): v is string => typeof v === 'string')
          : [],
      })),
  }));
}

/** Column choices saved for this source and file layout, if any. */
export async function fetchSavedMapping(source: string, headersKey: string): Promise<ImportMapping | null> {
  const { data, error } = await supabase
    .from('import_mappings')
    .select('mapping')
    .eq('source', source)
    .eq('headers_key', headersKey)
    .maybeSingle();
  if (error) throw error;
  return (data?.mapping as ImportMapping | undefined) ?? null;
}

/**
 * Saves the choices for this source and layout: updates the saved ones, or
 * adds them. (Not an upsert: admins may change only a saved row's mapping,
 * 0142, and an upsert would rewrite its source and layout too.)
 */
export async function saveMapping(source: string, headersKey: string, mapping: ImportMapping): Promise<void> {
  const { data, error } = await supabase
    .from('import_mappings')
    .update({ mapping })
    .eq('source', source)
    .eq('headers_key', headersKey)
    .select('id');
  if (error) throw error;
  if (data && data.length > 0) return;
  const { error: insertError } = await supabase
    .from('import_mappings')
    .insert({ source, headers_key: headersKey, mapping });
  if (insertError) throw insertError;
}

/**
 * Adds the batch and its rows, then has the database check them; returns the
 * batch id and totals. The batch says how many rows to expect (0147), and is
 * cancelled when anything fails, so part of a file is never left to bring in.
 */
export async function stageImport(input: {
  source: string;
  fileName: string | null;
  kind: ImportKind;
  newCategories: NewCategory[];
  newAttributes: NewAttribute[];
  rows: { rowNo: number; data: ImportRowData }[];
  /** The store its stock goes to (0163); left out, this register's. */
  locationId?: string | null;
}): Promise<{ batchId: string; summary: ImportSummary }> {
  const batchId = crypto.randomUUID();
  const { error: batchError } = await supabase.from('import_batches').insert({
    id: batchId,
    source: input.source,
    file_name: input.fileName,
    new_categories: input.newCategories,
    new_attributes: input.newAttributes,
    row_count: input.rows.length,
    ...(input.locationId ? { location_id: input.locationId } : {}),
  });
  if (batchError) throw batchError;

  try {
    for (let start = 0; start < input.rows.length; start += IMPORT_CHUNK_SIZE) {
      const chunk = input.rows.slice(start, start + IMPORT_CHUNK_SIZE).map((row) => ({
        batch_id: batchId,
        row_no: row.rowNo,
        kind: input.kind,
        data: row.data,
      }));
      const { error } = await supabase.from('import_rows').insert(chunk);
      if (error) throw error;
    }
    return { batchId, summary: await previewImport(batchId) };
  } catch (err) {
    // The first failure is the one to show; if cancelling fails too, the
    // database still refuses a batch with rows missing.
    await cancelImport(batchId).catch(() => undefined);
    throw err;
  }
}

export async function previewImport(batchId: string): Promise<ImportSummary> {
  const { data, error } = await supabase.rpc('preview_import', { p_batch_id: batchId });
  if (error) throw error;
  return data as ImportSummary;
}

export async function postImport(batchId: string, skipErrors: boolean): Promise<ImportSummary> {
  const { data, error } = await supabase.rpc('post_import', { p_batch_id: batchId, p_skip_errors: skipErrors });
  if (error) throw error;
  return data as ImportSummary;
}

export async function cancelImport(batchId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_import', { p_batch_id: batchId });
  if (error) throw error;
}

/** Every row of a batch, in file order (read in pages: a read stops at 1,000 rows). */
export async function fetchImportRows(batchId: string): Promise<ImportRowResult[]> {
  return fetchAllPages<ImportRowResult>((from, to) =>
    supabase
      .from('import_rows')
      .select('row_no, kind, data, action, message')
      .eq('batch_id', batchId)
      .order('row_no')
      .range(from, to),
  );
}

/** Past imports, newest first. */
export async function fetchImportBatches(): Promise<ImportBatch[]> {
  const { data, error } = await supabase
    .from('import_batches')
    .select('id, number, source, file_name, status, summary, created_at, posted_at')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as ImportBatch[];
}

/** "4 new · 1 update · 2 already here · 1 with problems". */
export function summaryText(summary: ImportSummary): string {
  const parts = [
    summary.new ? `${summary.new} new` : '',
    summary.update ? `${summary.update} to update` : '',
    summary.skip ? `${summary.skip} already here` : '',
    summary.error ? `${summary.error} with problems` : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'No rows';
}
