import { supabase } from './supabase';

export interface CategoryOption {
  id: string;
  name: string;
}

/** Every category, in the shop's order. */
export async function fetchCategoryOptions(): Promise<CategoryOption[]> {
  const { data, error } = await supabase.from('categories').select('id, name').order('sort_order').order('name');
  if (error) throw error;
  return (data ?? []) as CategoryOption[];
}

/** Category names by id. */
export async function fetchCategoryNames(): Promise<Record<string, string>> {
  const names: Record<string, string> = {};
  for (const category of await fetchCategoryOptions()) names[category.id] = category.name;
  return names;
}
