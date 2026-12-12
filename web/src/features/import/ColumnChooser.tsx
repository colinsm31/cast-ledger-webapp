import type { ParsedCsv } from '../../lib/csvParse';
import type { ImportCategory } from '../../lib/imports';
import {
  attributeKey,
  distinctValues,
  fieldsFor,
  suggestOption,
  valuesToMatch,
  type ColumnChoice,
  type ImportMapping,
} from '../../lib/importMapping';

const NEW_CATEGORY_PREFIX = 'new:';
const selectClass = 'w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm';
const inputClass = 'rounded-md border border-slate-300 px-2 py-1.5 text-sm';

interface ColumnChooserProps {
  parsed: ParsedCsv;
  mapping: ImportMapping;
  categories: readonly ImportCategory[];
  onChange: (mapping: ImportMapping) => void;
}

function choiceValue(choice: ColumnChoice): string {
  switch (choice.type) {
    case 'field':
      return `field:${choice.field}`;
    case 'attribute':
      return `attr:${choice.name}`;
    case 'new_attribute':
      return 'new';
    default:
      return 'skip';
  }
}

/** The fields of every category the rows go in, by name, with their dropdown choices merged. */
function categoryFields(mapping: ImportMapping, categories: readonly ImportCategory[]) {
  const names =
    mapping.category.mode === 'fixed' ? [mapping.category.name] : Object.values(mapping.category.values);
  const fields = new Map<string, { name: string; options: string[] | null }>();
  for (const category of categories.filter((c) => names.includes(c.name))) {
    for (const field of category.fields) {
      const known = fields.get(field.name);
      const options = field.value_type === 'enum' ? field.options : null;
      fields.set(field.name, {
        name: field.name,
        options: known?.options && options ? [...new Set([...known.options, ...options])] : (known?.options ?? options),
      });
    }
  }
  return [...fields.values()];
}

// The admin's choices for an import (6E): where the products go, what each
// column of the file becomes, and how a dropdown field's values are renamed.
export function ColumnChooser({ parsed, mapping, categories, onChange }: ColumnChooserProps) {
  const isProduct = mapping.kind === 'product';
  const fields = categoryFields(mapping, categories);
  const enumOptions = Object.fromEntries(
    fields.filter((f) => f.options !== null).map((f) => [f.name, f.options as string[]]),
  );

  function setColumn(header: string, value: string) {
    let choice: ColumnChoice = { type: 'skip' };
    if (value.startsWith('field:')) choice = { type: 'field', field: value.slice(6) };
    if (value.startsWith('attr:')) choice = { type: 'attribute', name: value.slice(5) };
    if (value === 'new') choice = { type: 'new_attribute', name: attributeKey(header), valueType: 'text', unit: '' };
    onChange({ ...mapping, columns: { ...mapping.columns, [header]: choice } });
  }

  function updateNewField(header: string, changes: Partial<Extract<ColumnChoice, { type: 'new_attribute' }>>) {
    const choice = mapping.columns[header];
    if (choice?.type !== 'new_attribute') return;
    onChange({ ...mapping, columns: { ...mapping.columns, [header]: { ...choice, ...changes } } });
  }

  /** A category picked by name, or a new one ("new:Name") added to the import's new categories. */
  function pickCategory(value: string): string {
    if (!value.startsWith(NEW_CATEGORY_PREFIX)) return value;
    return value.slice(NEW_CATEGORY_PREFIX.length);
  }

  function withNewCategory(next: ImportMapping, name: string): ImportMapping {
    const known = categories.some((c) => c.name.toLowerCase() === name.toLowerCase());
    const listed = next.newCategories.some((c) => c.name.toLowerCase() === name.toLowerCase());
    if (known || listed || !name.trim()) return next;
    return { ...next, newCategories: [...next.newCategories, { name: name.trim(), serialized: false }] };
  }

  function setFixedCategory(value: string) {
    const name = pickCategory(value);
    onChange(withNewCategory({ ...mapping, category: { mode: 'fixed', name } }, name));
  }

  function setCategoryColumn(column: string) {
    if (!column) {
      onChange({ ...mapping, category: { mode: 'fixed', name: '' } });
      return;
    }
    const values = Object.fromEntries(
      distinctValues(parsed, column).map((value) => [value, suggestOption(value, categories.map((c) => c.name)) ?? '']),
    );
    onChange({ ...mapping, category: { mode: 'column', column, values } });
  }

  function setCategoryForValue(value: string, picked: string) {
    if (mapping.category.mode !== 'column') return;
    const name = pickCategory(picked);
    const category = { ...mapping.category, values: { ...mapping.category.values, [value]: name } };
    onChange(withNewCategory({ ...mapping, category }, name));
  }

  function setValueMap(field: string, value: string, picked: string) {
    const current = { ...(mapping.valueMaps[field] ?? {}) };
    if (picked === '__add') delete current[value];
    else current[value] = picked === '__blank' ? null : picked;
    onChange({ ...mapping, valueMaps: { ...mapping.valueMaps, [field]: current } });
  }

  function toggleNewCategorySerialized(name: string, serialized: boolean) {
    onChange({
      ...mapping,
      newCategories: mapping.newCategories.map((c) => (c.name === name ? { ...c, serialized } : c)),
    });
  }

  const sample = (index: number) =>
    parsed.rows.map((row) => row[index]?.trim()).find((value) => value) ?? '';
  const toMatch = valuesToMatch(parsed, mapping, enumOptions);
  const usedNewCategories = mapping.newCategories.filter((c) =>
    mapping.category.mode === 'fixed'
      ? c.name === mapping.category.name
      : Object.values(mapping.category.values).includes(c.name),
  );

  const categoryPicker = (value: string, onPick: (value: string) => void, newName: string, label: string) => (
    <select aria-label={label} value={value} onChange={(e) => onPick(e.target.value)} className={selectClass}>
      <option value="">Choose…</option>
      {categories.map((c) => (
        <option key={c.name} value={c.name}>
          {c.name}
        </option>
      ))}
      {mapping.newCategories
        .filter((c) => !categories.some((known) => known.name === c.name))
        .map((c) => (
          <option key={`new-${c.name}`} value={c.name}>
            {c.name} (new)
          </option>
        ))}
      {newName && !categories.some((c) => c.name.toLowerCase() === newName.toLowerCase()) &&
        !mapping.newCategories.some((c) => c.name.toLowerCase() === newName.toLowerCase()) && (
          <option value={`${NEW_CATEGORY_PREFIX}${newName}`}>Add a new category “{newName}”</option>
        )}
    </select>
  );

  return (
    <div className="space-y-6">
      {isProduct && (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Category</h2>
          <label className="block space-y-1 text-sm">
            <span className="text-slate-600">Where the category comes from</span>
            <select
              aria-label="Category comes from"
              value={mapping.category.mode === 'column' ? mapping.category.column : ''}
              onChange={(e) => setCategoryColumn(e.target.value)}
              className={selectClass}
            >
              <option value="">The same category for the whole file</option>
              {parsed.headers.map((header) => (
                <option key={header} value={header}>
                  The “{header}” column
                </option>
              ))}
            </select>
          </label>
          {mapping.category.mode === 'fixed' ? (
            <div className="space-y-2">
              {categoryPicker(mapping.category.name, setFixedCategory, '', 'Category')}
              <NewCategoryInput onAdd={(name) => setFixedCategory(`${NEW_CATEGORY_PREFIX}${name}`)} />
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-1 font-medium">In the file</th>
                  <th className="py-1 font-medium">Category</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(mapping.category.values).map(([value, name]) => (
                  <tr key={value}>
                    <td className="py-1 pr-3">{value}</td>
                    <td className="py-1">
                      {categoryPicker(name, (picked) => setCategoryForValue(value, picked), value, `Category for ${value}`)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {usedNewCategories.map((c) => (
            <label key={c.name} className="flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={c.serialized}
                onChange={(e) => toggleNewCategorySerialized(c.name, e.target.checked)}
              />
              “{c.name}” is a new category: track each item on its own (like racquets)
            </label>
          ))}
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={mapping.demoFrames}
              onChange={(e) => onChange({ ...mapping, demoFrames: e.target.checked })}
            />
            These are demo racquets
          </label>
        </section>
      )}

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h2 className="font-semibold text-slate-900">Columns</h2>
          <p className="text-sm text-slate-500">
            Choose what each column becomes in AceStock. A column that doesn&apos;t fit anything can become a new
            field of the category, or be left out.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-3 font-medium">Column</th>
                <th className="py-1 pr-3 font-medium">Example</th>
                <th className="py-1 font-medium">Brings in as</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {parsed.headers.map((header, index) => {
                const choice = mapping.columns[header] ?? { type: 'skip' };
                return (
                  <tr key={header} className="align-top">
                    <td className="py-2 pr-3 font-medium text-slate-900">{header}</td>
                    <td className="max-w-[12rem] truncate py-2 pr-3 text-slate-500">{sample(index)}</td>
                    <td className="space-y-2 py-2">
                      <select
                        aria-label={`Bring in ${header} as`}
                        value={choiceValue(choice)}
                        onChange={(e) => setColumn(header, e.target.value)}
                        className={selectClass}
                      >
                        <option value="skip">Don&apos;t import</option>
                        <optgroup label={isProduct ? 'Product' : 'Customer'}>
                          {fieldsFor(mapping.kind).map((field) => (
                            <option key={field.key} value={`field:${field.key}`}>
                              {field.label}
                            </option>
                          ))}
                        </optgroup>
                        {isProduct && fields.length > 0 && (
                          <optgroup label="Category fields">
                            {fields.map((field) => (
                              <option key={field.name} value={`attr:${field.name}`}>
                                {field.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {isProduct && <option value="new">A new field…</option>}
                      </select>
                      {choice.type === 'new_attribute' && (
                        <div className="flex flex-wrap gap-2">
                          <input
                            aria-label={`New field name for ${header}`}
                            value={choice.name}
                            onChange={(e) => updateNewField(header, { name: e.target.value })}
                            className={`${inputClass} w-40`}
                          />
                          <select
                            aria-label={`New field type for ${header}`}
                            value={choice.valueType}
                            onChange={(e) =>
                              updateNewField(header, { valueType: e.target.value === 'number' ? 'number' : 'text' })
                            }
                            className={inputClass}
                          >
                            <option value="text">Text</option>
                            <option value="number">Number</option>
                          </select>
                          {choice.valueType === 'number' && (
                            <input
                              aria-label={`Unit for ${header}`}
                              placeholder="Unit (optional)"
                              value={choice.unit}
                              onChange={(e) => updateNewField(header, { unit: e.target.value })}
                              className={`${inputClass} w-32`}
                            />
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {toMatch.map(({ field, column, values }) => (
        <section key={field} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div>
            <h2 className="font-semibold text-slate-900">Values for {field}</h2>
            <p className="text-sm text-slate-500">
              These values in “{column}” aren&apos;t choices for {field} yet. Match each to one of the shop&apos;s
              choices, add it as a new choice, or leave it blank.
            </p>
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {values.map((value) => {
                const mapped = mapping.valueMaps[field]?.[value];
                const options = enumOptions[field] ?? [];
                const picked = mapped === undefined ? '__add' : mapped === null ? '__blank' : mapped;
                return (
                  <tr key={value}>
                    <td className="py-1.5 pr-3">{value}</td>
                    <td className="py-1.5">
                      <select
                        aria-label={`${field} value ${value}`}
                        value={picked}
                        onChange={(e) => setValueMap(field, value, e.target.value)}
                        className={selectClass}
                      >
                        <option value="__add">Add “{value}” as a new choice</option>
                        <option value="__blank">Leave blank</option>
                        {options.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

function NewCategoryInput({ onAdd }: { onAdd: (name: string) => void }) {
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const input = e.currentTarget.elements.namedItem('newCategory') as HTMLInputElement;
        if (input.value.trim()) onAdd(input.value.trim());
        input.value = '';
      }}
    >
      <input name="newCategory" aria-label="New category name" placeholder="Or a new category…" className={`${inputClass} flex-1`} />
      <button type="submit" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700">
        Add
      </button>
    </form>
  );
}
