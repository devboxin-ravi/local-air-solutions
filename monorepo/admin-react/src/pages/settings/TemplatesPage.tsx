/**
 * Notification templates per event and channel. Placeholders use {{name}}.
 */

import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { useTemplateFilter, useTemplates, useUpdateTemplate } from '@/hooks/useEngagement';
import { useAuth } from '@/hooks/useAuth';
import { useFormErrors } from '@/hooks/useFormErrors';
import { templateSchema } from '@/lib/validation';
import { LIMITS, PLACEHOLDERS, TEMPLATES_UI } from '@/constants/ui';
import { ROUTES } from '@/constants/routes';
import { humanize } from '@/lib/utils';
import type { Template } from '@/types';
import { ActiveBadge, EmptyState, ErrorState, Field, LoadingBlock, PageHeader } from '@/components/common';
import { FilterBar, SearchInput, SelectFilter } from '@/components/Filters';
import { Button, Card, Input, Label, Switch, Textarea } from '@/components/ui/primitives';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, Tabs, TabsList, TabsTrigger } from '@/components/ui/overlays';

export default function TemplatesPage() {
  const { can } = useAuth();
  const { data, isLoading, error, refetch } = useTemplates();
  const update = useUpdateTemplate();
  const [channel, setChannel] = useState<string>(TEMPLATES_UI.CHANNELS[0].value);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<Template | null>(null);
  const [draft, setDraft] = useState({ subject: '', body: '', isActive: true });
  const { errors, validate, clear, fromServer, reset } = useFormErrors();
  const saveTemplate = () => {
    const parsed = validate(templateSchema, draft);
    if (!parsed || !editing) return;
    update.mutate({ id: editing.id, body: { subject: parsed.subject || null, body: parsed.body, isActive: parsed.isActive } }, { onSuccess: () => setEditing(null), onError: (e) => fromServer(e) });
  };
  const { rows, counts } = useTemplateFilter(data, { channel, search, status });
  const channelInfo = TEMPLATES_UI.CHANNELS.find((c) => c.value === channel);

  if (isLoading) return <LoadingBlock rows={6} />;
  if (error) return <ErrorState message={(error as Error).message} onRetry={() => refetch()} />;

  return (
    <>
      <PageHeader title="Notification Templates" description="Wording of messages sent for each event. Use placeholders like {{bookingNumber}}, {{date}}, {{amount}}." breadcrumbs={[{ label: 'Settings', to: ROUTES.SETTINGS_HOME }, { label: 'Templates' }]} />
      <Tabs value={channel} onValueChange={setChannel} className="mb-3">
        <TabsList>
          {TEMPLATES_UI.CHANNELS.map((c) => (
            <TabsTrigger key={c.value} value={c.value}>
              {c.label} <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{counts[c.value] ?? 0}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {channelInfo && <p className="mb-4 text-[13px] text-muted-foreground">{channelInfo.hint}</p>}
      <div className="mb-4">
        <FilterBar>
          <SearchInput value={search} onChange={setSearch} placeholder={TEMPLATES_UI.SEARCH_PLACEHOLDER} />
          <SelectFilter placeholder="All statuses" value={status} onChange={setStatus} options={[...TEMPLATES_UI.STATUS_OPTIONS]} className="sm:w-44" />
        </FilterBar>
      </div>
      {rows.length === 0 && <EmptyState title={TEMPLATES_UI.EMPTY_TITLE} description={TEMPLATES_UI.EMPTY_DESCRIPTION} />}
      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {rows.map((t) => (
          <Card key={t.id} className="flex flex-col p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-display font-bold text-brand-navy">{humanize(t.eventType)}</p>
              <ActiveBadge active={t.isActive} />
            </div>
            {t.subject && <p className="mt-2 text-[13px] font-semibold text-slate-700">{t.subject}</p>}
            <p className="mt-1 flex-1 text-[13px] text-slate-600">{t.body}</p>
            {can('notifications.manage') && <Button variant="ghost" size="sm" className="mt-3 self-start" onClick={() => { setEditing(t); setDraft({ subject: t.subject ?? '', body: t.body, isActive: t.isActive }); }}><Pencil /> Edit</Button>}
          </Card>
        ))}
      </div>
      <Dialog open={!!editing} onOpenChange={(o) => { if (!o) { setEditing(null); reset(); } }}>
        <DialogContent>
          <DialogHeader title={editing ? `${humanize(editing.eventType)} · ${TEMPLATES_UI.CHANNELS.find((c) => c.value === editing.channel)?.label ?? humanize(editing.channel)}` : ''} />
          <DialogBody className="space-y-4">
            <Field label="Title / subject" error={errors.subject} htmlFor="template-subject">
              <Input id="template-subject" placeholder={PLACEHOLDERS.TEMPLATE_SUBJECT} value={draft.subject} maxLength={LIMITS.TEMPLATE_SUBJECT_MAX} onChange={(e) => { setDraft({ ...draft, subject: e.target.value }); clear('subject'); }} />
            </Field>
            <Field label="Message" required error={errors.body} htmlFor="template-body" hint="Placeholders: {{bookingNumber}}, {{date}}, {{amount}}" counter={{ value: draft.body.length, max: LIMITS.TEMPLATE_BODY_MAX }}>
              <Textarea id="template-body" placeholder={PLACEHOLDERS.TEMPLATE_BODY} value={draft.body} maxLength={LIMITS.TEMPLATE_BODY_MAX} onChange={(e) => { setDraft({ ...draft, body: e.target.value }); clear('body'); }} className="min-h-[140px]" />
            </Field>
            <div className="flex items-center justify-between rounded-xl border bg-slate-50/50 px-4 py-3"><Label>Active</Label><Switch checked={draft.isActive} onCheckedChange={(v) => setDraft({ ...draft, isActive: v })} /></div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button loading={update.isPending} onClick={saveTemplate}>Save template</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
