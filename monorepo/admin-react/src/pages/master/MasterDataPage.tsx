/**
 * Generic master-data management: states, cities, branches, service areas, skills & products.
 * Hierarchy: Company → State → City → Branch → Service Area.
 */

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Pencil, Plus } from 'lucide-react';
import { useMasterActions, useMasterList } from '@/hooks/useCatalog';
import { useBranches, useCities, useStates, fieldErrors } from '@/hooks/useApi';
import { useFormErrors } from '@/hooks/useFormErrors';
import { emptyToNull, masterSchemas } from '@/lib/validation';
import { coordinatesError, formatCoordinates } from '@/lib/utils';
import { COORDINATES, LIMITS, MESSAGES, PLACEHOLDERS, ROW_ACTIONS } from '@/constants/ui';
import { useAuth } from '@/hooks/useAuth';
import { useBranchScope } from '@/hooks/useBranchScope';
import { ROUTES } from '@/constants/routes';
import type { MasterResource } from '@/services/catalogService';
import { ActiveBadge, ConfirmDialog, Field, PageHeader, ReadOnlyFields } from '@/components/common';
import { CoordinatesInput, MapIconLink } from '@/components/CoordinatesInput';
import { DataTable, RowActions, type Column } from '@/components/DataTable';
import { FilterBar, SearchInput } from '@/components/Filters';
import { Button, Input, Label, NativeSelect, Switch } from '@/components/ui/primitives';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, Tabs, TabsList, TabsTrigger } from '@/components/ui/overlays';

type Row = Record<string, unknown> & { id: number; name: string; isActive: boolean };
type FieldDef = {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'select' | 'coordinates';
  required?: boolean;
  options?: 'states' | 'cities' | 'branches';
  hint?: string;
  upper?: boolean;
  input?: 'tel' | 'email';
  maxLength?: number;
  placeholder?: string;
  /** Spans both columns in the dialog. */
  wide?: boolean;
};

/** Resources whose rows belong to a branch: the header branch selector filters them. */
const BRANCH_SCOPED = new Set(['service-areas']);

const CONFIG: Record<string, { resource: MasterResource; title: string; singular: string; description: string; fields: FieldDef[]; columns: Array<{ key: string; header: string; render?: (r: Row) => React.ReactNode }> }> = {
  states: {
    resource: 'states',
    title: 'States',
    singular: 'state',
    description: 'States where the company operates.',
    fields: [{ key: 'name', label: 'Name', placeholder: PLACEHOLDERS.NAME, required: true, maxLength: LIMITS.NAME_MAX }, { key: 'code', label: 'Code', required: true, upper: true, hint: 'Letters only, e.g. CG', placeholder: PLACEHOLDERS.STATE_CODE, maxLength: 10 }],
    columns: [{ key: 'code', header: 'Code' }, { key: 'cities', header: 'Cities', render: (r) => (r._count as { cities?: number })?.cities ?? 0 }],
  },
  cities: {
    resource: 'cities',
    title: 'Cities',
    singular: 'city',
    description: 'Cities grouped by state.',
    fields: [{ key: 'stateId', label: 'State', type: 'select', options: 'states', required: true }, { key: 'name', label: 'Name', placeholder: PLACEHOLDERS.NAME, required: true, maxLength: LIMITS.NAME_MAX }],
    columns: [{ key: 'state', header: 'State', render: (r) => (r.state as { name?: string })?.name }, { key: 'branches', header: 'Branches', render: (r) => (r._count as { branches?: number })?.branches ?? 0 }],
  },
  branches: {
    resource: 'branches',
    title: 'Branches',
    singular: 'branch',
    description: 'Operational branches. Staff, customers, bookings and reports are scoped by branch.',
    fields: [
      { key: 'stateIdUi', label: 'State', type: 'select', options: 'states', required: true },
      { key: 'cityId', label: 'City', type: 'select', options: 'cities', required: true },
      { key: 'code', label: 'Code', required: true, upper: true, hint: 'e.g. RPR-01', placeholder: PLACEHOLDERS.BRANCH_CODE, maxLength: 20 },
      { key: 'name', label: 'Name', placeholder: PLACEHOLDERS.NAME, required: true, maxLength: LIMITS.NAME_MAX },
      { key: 'address', label: 'Address', placeholder: PLACEHOLDERS.ADDRESS, maxLength: LIMITS.ADDRESS_MAX, wide: true },
      { key: 'phone', label: 'Phone', placeholder: PLACEHOLDERS.MOBILE, hint: '10-digit mobile', input: 'tel', maxLength: 10 },
      { key: 'email', label: 'Email', placeholder: PLACEHOLDERS.EMAIL, input: 'email', maxLength: LIMITS.EMAIL_MAX },
      { key: 'gstin', label: 'GSTIN', upper: true, maxLength: 15, placeholder: '22AAAAA0000A1Z5' },
      { key: 'latitude', label: 'Latitude', placeholder: PLACEHOLDERS.LATITUDE, type: 'number' },
      { key: 'longitude', label: 'Longitude', placeholder: PLACEHOLDERS.LONGITUDE, type: 'number' },
    ],
    columns: [
      { key: 'code', header: 'Code' },
      { key: 'city', header: 'City', render: (r) => { const c = r.city as { name?: string; state?: { name?: string } }; return `${c?.name ?? ''}, ${c?.state?.name ?? ''}`; } },
      { key: 'phone', header: 'Phone' },
      { key: 'counts', header: 'Areas / Staff / Customers', render: (r) => { const c = r._count as Record<string, number>; return `${c?.serviceAreas ?? 0} / ${c?.staff ?? 0} / ${c?.customers ?? 0}`; } },
    ],
  },
  'service-areas': {
    resource: 'service-areas',
    title: 'Service Areas',
    singular: 'service area',
    description: 'Localities served by each branch. PIN codes map customer addresses to branches automatically.',
    fields: [
      { key: 'branchId', label: 'Branch', type: 'select', options: 'branches', required: true },
      { key: 'name', label: 'Area name', placeholder: PLACEHOLDERS.AREA_NAME, required: true, maxLength: LIMITS.NAME_MAX },
      { key: 'pincodes', label: 'PIN codes', placeholder: PLACEHOLDERS.PINCODES, hint: 'Comma-separated, e.g. 492001,492004', maxLength: 1000 },
      { key: 'radiusKm', label: 'Radius (km)', placeholder: PLACEHOLDERS.RADIUS_KM, type: 'number' },
      { key: 'coordinates', label: COORDINATES.LABEL, type: 'coordinates', wide: true },
    ],
    columns: [{ key: 'branch', header: 'Branch', render: (r) => (r.branch as { name?: string })?.name }, { key: 'pincodes', header: 'PIN codes' }, { key: 'staff', header: 'Technicians', render: (r) => (r._count as { staff?: number })?.staff ?? 0 }],
  },
  skills: { resource: 'skills', title: 'Skills', singular: 'skill', description: 'Technician skills used for smart assignment.', fields: [{ key: 'name', label: 'Name', placeholder: PLACEHOLDERS.NAME, required: true, maxLength: LIMITS.NAME_MAX }], columns: [] },
  products: {
    resource: 'products',
    title: 'Products',
    singular: 'product',
    description: 'Product types customers choose when booking.',
    fields: [{ key: 'name', label: 'Name', placeholder: PLACEHOLDERS.NAME, required: true, maxLength: LIMITS.NAME_MAX }, { key: 'category', label: 'Category', placeholder: PLACEHOLDERS.PRODUCT_CATEGORY, maxLength: 100 }, { key: 'sortOrder', label: 'Sort order', placeholder: PLACEHOLDERS.SORT_ORDER, type: 'number', hint: '0 shows first' }],
    columns: [{ key: 'category', header: 'Category' }],
  },
};

export default function MasterDataPage() {
  const { resource: param } = useParams();
  const [tab, setTab] = useState<'skills' | 'products'>('skills');
  const resourceKey = param === 'skills-products' ? tab : (param ?? 'states');
  const cfg = CONFIG[resourceKey] ?? CONFIG.states;
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const { branchId: scopeBranchId } = useBranchScope();
  const branchFilter = BRANCH_SCOPED.has(resourceKey) ? scopeBranchId : undefined;
  const { data, isLoading, error, refetch } = useMasterList<Row>(cfg.resource, { search: search || undefined, branchId: branchFilter });
  const actions = useMasterActions(cfg.resource);
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  /** View: the same form as Edit, every field read-only. */
  const [readOnly, setReadOnly] = useState(false);
  const openForm = (target: Row | 'new', view = false) => {
    setReadOnly(view);
    setEditing(target);
  };
  const [form, setForm] = useState<Record<string, string | boolean>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const { errors, validate, clear, fromServer, reset } = useFormErrors();
  const [toDelete, setToDelete] = useState<Row | null>(null);
  const states = useStates();
  const cities = useCities((form.stateIdUi as string) || undefined);
  const { data: branches } = useBranches();

  useEffect(() => {
    setFormError(null);
    reset();
    if (editing === 'new') setForm({ isActive: true, ...(branchFilter && cfg.fields.some((f) => f.key === 'branchId') ? { branchId: String(branchFilter) } : {}) });
    else if (editing) {
      const f: Record<string, string | boolean> = { isActive: editing.isActive };
      cfg.fields.forEach((d) => (f[d.key] = editing[d.key] === null || editing[d.key] === undefined ? '' : String(editing[d.key])));
      if (cfg.fields.some((d) => d.type === 'coordinates')) f.coordinates = formatCoordinates(editing.latitude, editing.longitude);
      if (resourceKey === 'branches') f.stateIdUi = String((editing.city as { state?: { id?: number } })?.state?.id ?? '');
      setForm(f);
    }
  }, [editing, cfg.fields, resourceKey, reset, branchFilter]);

  const options = useMemo(() => ({ states: states.data ?? [], cities: cities.data ?? [], branches: branches ?? [] }), [states.data, cities.data, branches]);

  /** Place the map button searches for until coordinates are entered. */
  const placeQuery = (name: unknown, branchId: unknown): string => {
    const branch = branches?.find((b) => String(b.id) === String(branchId));
    return [name, branch?.city?.name ?? branch?.name, branch?.city?.state?.name].filter(Boolean).join(', ');
  };

  /** A complete point in the wrong place is flagged while typing, before the map is opened or saved. */
  const coordinatesWarning = (value: unknown): string | undefined => {
    const problem = coordinatesError(String(value ?? ''));
    return problem === MESSAGES.COORDINATES_OUTSIDE ? problem : undefined;
  };

  const setField = (key: string, value: string | boolean, extra: Record<string, string> = {}) => {
    setForm((f) => ({ ...f, [key]: value, ...extra }));
    clear(key);
  };

  const save = async () => {
    setFormError(null);
    const values = Object.fromEntries(cfg.fields.map((f) => [f.key, form[f.key] ?? '']).concat([['isActive', !!form.isActive]]));
    const parsed = validate(masterSchemas[resourceKey] ?? masterSchemas.skills, values) as Record<string, unknown> | null;
    if (!parsed) return;
    const { stateIdUi: _uiOnly, ...body } = emptyToNull(parsed);
    try {
      if (editing === 'new') await actions.create.mutateAsync(body);
      else if (editing) await actions.update.mutateAsync({ id: editing.id, body });
      setEditing(null);
    } catch (e) {
      const message = fromServer(e);
      setFormError(Object.keys(fieldErrors(e)).length ? null : message);
    }
  };

  const extraColumns = cfg.columns.map((c) => ({ key: c.key, header: c.header, cell: (r: Row) => (c.render ? c.render(r) : String(r[c.key] ?? '—')) }));
  // Order: S.No. (table) → Code (when the resource has one) → name → other columns.
  const codeColumn = extraColumns.filter((c) => c.key === 'code');
  const columns: Column<Row>[] = [
    ...codeColumn,
    // Header names the record (State, City, Branch…) instead of a generic "Name".
    { key: 'name', header: cfg.singular.charAt(0).toUpperCase() + cfg.singular.slice(1), cell: (r) => <span className="font-semibold text-brand-navy">{r.name}</span> },
    ...extraColumns.filter((c) => c.key !== 'code'),
    ...(cfg.fields.some((f) => f.type === 'coordinates')
      ? [{ key: 'map', header: COORDINATES.COLUMN, align: 'center' as const, cell: (r: Row) => <MapIconLink value={formatCoordinates(r.latitude, r.longitude)} fallbackQuery={placeQuery(r.name, r.branchId)} /> }]
      : []),
    { key: 'isActive', header: 'Status', cell: (r) => <ActiveBadge active={r.isActive} /> },
    {
      key: 'actions',
      header: ROW_ACTIONS.HEADER,
      align: 'right',
      cell: (r) => (
        <RowActions
          onView={() => openForm(r, true)}
          onEdit={can('masterData.edit') ? () => openForm(r) : undefined}
          onDelete={can('masterData.delete') && r.isActive ? () => setToDelete(r) : undefined}
        />
      ),
    },
  ];


  return (
    <>
      <PageHeader
        title={param === 'skills-products' ? 'Staff Skills & Products' : cfg.title}
        description={cfg.description}
        breadcrumbs={[{ label: 'Master Data', to: ROUTES.STATES }, { label: cfg.title }]}
        actions={can('masterData.create') && <Button onClick={() => openForm('new')}><Plus /> Add {cfg.singular}</Button>}
      />
      {param === 'skills-products' && (
        <Tabs value={tab} onValueChange={(v) => setTab(v as 'skills' | 'products')} className="mb-4">
          <TabsList><TabsTrigger value="skills">Skills</TabsTrigger><TabsTrigger value="products">Products</TabsTrigger></TabsList>
        </Tabs>
      )}
      <DataTable columns={columns} rows={data} rowKey={(r) => r.id} loading={isLoading} error={error ? (error as Error).message : null} onRetry={refetch} toolbar={<FilterBar><SearchInput value={search} onChange={setSearch} placeholder={`Search ${cfg.title.toLowerCase()}…`} /></FilterBar>} />

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent size={cfg.fields.length > 4 ? 'lg' : 'md'}>
          <DialogHeader title={`${editing === 'new' ? 'Add' : readOnly ? ROW_ACTIONS.VIEW : ROW_ACTIONS.EDIT} ${cfg.singular}`} />
          <DialogBody>
            <ReadOnlyFields readOnly={readOnly} className="grid gap-4 sm:grid-cols-2">
            {cfg.fields.map((f) => (
              <Field key={f.key} label={f.label} required={f.required} hint={f.hint} error={errors[f.key] ?? (f.type === 'coordinates' ? errors.latitude ?? errors.longitude ?? coordinatesWarning(form[f.key]) : undefined)} htmlFor={`master-${f.key}`} className={cfg.fields.length <= 2 || f.wide ? 'sm:col-span-2' : undefined}>
                {f.type === 'select' ? (
                  <NativeSelect searchable id={`master-${f.key}`} value={String(form[f.key] ?? '')} onChange={(e) => setField(f.key, e.target.value, f.key === 'stateIdUi' ? { cityId: '' } : {})}>
                    <option value="">Select {f.label.toLowerCase()}</option>
                    {options[f.options as 'states' | 'cities' | 'branches'].map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </NativeSelect>
                ) : f.type === 'coordinates' ? (
                  <CoordinatesInput id={`master-${f.key}`} value={String(form[f.key] ?? '')} onChange={(v) => setField(f.key, v)} fallbackQuery={placeQuery(form.name, form.branchId)} />
                ) : (
                  <Input
                    id={`master-${f.key}`}
                    type={f.type === 'number' ? 'number' : f.input ?? 'text'}
                    inputMode={f.input === 'tel' ? 'numeric' : f.type === 'number' ? 'decimal' : undefined}
                    step="any"
                    maxLength={f.maxLength}
                    placeholder={f.placeholder}
                    value={String(form[f.key] ?? '')}
                    className={f.upper ? 'uppercase' : undefined}
                    onChange={(e) => setField(f.key, f.upper ? e.target.value.toUpperCase() : f.input === 'tel' ? e.target.value.replace(/\D/g, '') : e.target.value)}
                  />
                )}
              </Field>
            ))}
            <div className="flex items-center justify-between rounded-lg border px-3.5 py-3 sm:col-span-2">
              <Label>Active</Label>
              <Switch checked={!!form.isActive} onCheckedChange={(v) => setField('isActive', v)} />
            </div>
            {formError && <p className="rounded-lg bg-red-50 p-2.5 text-[13px] text-red-700 sm:col-span-2">{formError}</p>}
            </ReadOnlyFields>
          </DialogBody>
          <DialogFooter>
            {readOnly ? (
              <>
                <Button variant="outline" onClick={() => setEditing(null)}>{ROW_ACTIONS.CLOSE}</Button>
                {can('masterData.edit') && <Button onClick={() => setReadOnly(false)}><Pencil /> {ROW_ACTIONS.EDIT}</Button>}
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                <Button loading={actions.create.isPending || actions.update.isPending} onClick={save}>Save</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)} title={`Delete ${toDelete?.name}?`} description={ROW_ACTIONS.DEACTIVATE_NOTE} confirmLabel="Delete" destructive loading={actions.remove.isPending} onConfirm={() => toDelete && actions.remove.mutate(toDelete.id, { onSuccess: () => setToDelete(null) })} />
    </>
  );
}
