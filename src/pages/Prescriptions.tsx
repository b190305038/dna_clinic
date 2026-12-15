import { CopyPlus, Download, Eye, FilePlus2, FileSignature, MoreHorizontal, Pencil, Printer, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { openNewRx } from '@/components/NewRxDialog';
import { confirmDialog, printNode } from '@/components/overlays';
import { PrescriptionDocument } from '@/components/documents';
import { DataTable, FilterBar, StatusBadge } from '@/components/patterns';
import { Avatar, Button, Card, EmptyState, Menu, PageHeader, Tabs } from '@/components/ui';
import { duplicateAsDraft } from '@/store/actions';
import { can, db, useDB } from '@/store/db';
import type { RxStatus } from '@/store/types';
import { downloadCSV, fmtDate, fmtDateTime, todayISO } from '@/lib/utils';

export default function Prescriptions() {
  const s = useDB();
  const [, nav] = useLocation();
  const [tab, setTab] = useState<'all' | RxStatus>('all');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return s.prescriptions
      .filter((r) => (tab === 'all' ? true : tab === 'ready' ? ['draft', 'ready'].includes(r.status) && r.status === 'ready' : r.status === tab))
      .filter((r) => (!from || r.date >= from) && (!to || r.date <= to))
      .map((r) => ({ r, p: s.patients.find((p) => p.id === r.patientId)! }))
      .filter(({ r, p }) => !t || r.ref.toLowerCase().includes(t) || p?.name.toLowerCase().includes(t) || p?.mrn.toLowerCase().includes(t) || r.data.diagnoses.some((d) => d.text.toLowerCase().includes(t)) || r.data.medicines.some((m) => m.brand.toLowerCase().includes(t)))
      .sort((a, b) => b.r.updatedAt.localeCompare(a.r.updatedAt));
  }, [s.prescriptions, s.patients, tab, q, from, to]);

  const count = (st: RxStatus) => s.prescriptions.filter((r) => r.status === st).length;

  const exportCsv = () => {
    downloadCSV(`prescriptions-${todayISO()}.csv`, rows.map(({ r, p }) => ({ ref: r.ref, version: r.version, status: r.status, date: r.date, patient: p?.name, mrn: p?.mrn, department: s.departments.find((d) => d.id === r.department)?.name, doctor: s.users.find((u) => u.id === r.doctorId)?.name, diagnosis: r.data.diagnoses.map((d) => d.text).join('; '), medicines: r.data.medicines.length, printed: r.printCount })));
    db.logAudit('export', 'prescriptions', `Exported ${rows.length} prescriptions (CSV)`);
  };

  return (
    <div>
      <PageHeader
        title="Prescriptions"
        subtitle="Drafts, issued prescriptions and their full version history."
        actions={
          <>
            {can(s, 'reports.view') && <Button icon={<Download />} onClick={exportCsv}>Export CSV</Button>}
            {can(s, 'rx.edit') && <Button variant="primary" icon={<FilePlus2 />} onClick={() => openNewRx()}>New prescription</Button>}
          </>
        }
      />
      <Card>
        <FilterBar
          tabs={<Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'all', label: 'All', count: s.prescriptions.length },
              { value: 'draft', label: 'Drafts', count: count('draft') },
              { value: 'issued', label: 'Issued', count: count('issued') },
              { value: 'superseded', label: 'Amended', count: count('superseded') },
              { value: 'voided', label: 'Voided', count: count('voided') },
            ]}
          />}
          search={{ value: q, onChange: setQ, placeholder: 'Search ref, patient, diagnosis or medicine…' }}
          dateRange={{ from, to, onChange: (f, x) => { setFrom(f); setTo(x); } }}
          active={!!(q || from || to)}
          onClear={() => { setQ(''); setFrom(''); setTo(''); }}
        />
        <DataTable
          label="Prescriptions"
          rows={rows}
          rowKey={({ r }) => r.id}
          resetKey={[tab, q, from, to]}
          pageSize={25}
          onRowClick={({ r }) => nav(['draft', 'ready'].includes(r.status) && can(s, 'rx.edit') ? `/prescriptions/${r.id}/edit` : `/prescriptions/${r.id}`)}
          empty={<EmptyState icon={<FileSignature />} title="No prescriptions match" description="Try a different filter, or start a new prescription." action={can(s, 'rx.edit') && <Button variant="primary" onClick={() => openNewRx()}>New prescription</Button>} />}
          columns={[
            {
              key: 'ref', header: 'Reference', mobile: 'primary', sortValue: ({ r }) => r.ref,
              cell: ({ r }) => (
                <div>
                  <div className="font-semibold">{r.ref}</div>
                  <div className="text-xs text-muted">v{r.version}{r.department ? ` • ${s.departments.find((d) => d.id === r.department)?.name ?? ''}` : ''}</div>
                </div>
              ),
            },
            {
              key: 'patient', header: 'Patient', sortValue: ({ p }) => p?.name ?? '',
              cell: ({ p }) => (
                <div className="flex items-center gap-2.5">
                  <Avatar name={p?.name ?? '?'} size="sm" className="max-md:hidden" />
                  <div>
                    <div className="font-medium">{p?.name}</div>
                    <div className="text-xs text-muted max-md:hidden">{p?.mrn}</div>
                  </div>
                </div>
              ),
            },
            { key: 'dx', header: 'Diagnosis', className: 'max-w-[240px] truncate', cell: ({ r }) => r.data.diagnoses.map((d) => d.text).join(', ') || <span className="text-muted">—</span> },
            { key: 'meds', header: 'Medicines', className: 'max-lg:hidden', sortValue: ({ r }) => r.data.medicines.length, cell: ({ r }) => r.data.medicines.length },
            {
              key: 'date', header: 'Date', sortValue: ({ r }) => r.date,
              cell: ({ r }) => (
                <div>
                  <div>{fmtDate(r.date)}</div>
                  <div className="text-xs text-muted max-md:hidden">{r.status === 'draft' ? `edited ${fmtDateTime(r.updatedAt)}` : r.issuedBy}</div>
                </div>
              ),
            },
            { key: 'status', header: 'Status', mobile: 'primary', sortValue: ({ r }) => r.status, cell: ({ r }) => <StatusBadge domain="prescription" value={r.status} /> },
          ]}
          actions={({ r, p }) => (
            <Menu
              trigger={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${r.ref}`}><MoreHorizontal /></Button>}
              items={[
                { label: 'Open', icon: <Eye />, onClick: () => nav(`/prescriptions/${r.id}`) },
                ['draft', 'ready'].includes(r.status) && can(s, 'rx.edit') && { label: 'Edit draft', icon: <Pencil />, onClick: () => nav(`/prescriptions/${r.id}/edit`) },
                {
                  label: 'Print',
                  icon: <Printer />,
                  onClick: () => {
                    const ch = s.chambers.find((c) => c.id === r.chamberId)!;
                    const doc = s.users.find((u) => u.id === r.doctorId)!;
                    printNode(<PrescriptionDocument rx={r} patient={p} chamber={ch} doctor={doc} />, r.ref);
                  },
                },
                can(s, 'rx.edit') && { label: 'Duplicate as new draft', icon: <CopyPlus />, onClick: () => { const c = duplicateAsDraft(r.id); toast.success(`Draft ${c.ref} created`); nav(`/prescriptions/${c.id}/edit`); } },
                r.status === 'draft' && can(s, 'rx.edit') && 'sep',
                r.status === 'draft' && can(s, 'rx.edit') && {
                  label: 'Delete draft',
                  icon: <Trash2 />,
                  danger: true,
                  onClick: async () => {
                    if (await confirmDialog({ title: `Delete draft ${r.ref}?`, message: 'Drafts have not been issued and can be deleted.', danger: true, confirmLabel: 'Delete' })) {
                      db.remove('prescriptions', r.id, { audit: `Deleted draft ${r.ref}` });
                      toast.success('Draft deleted');
                    }
                  },
                },
              ]}
            />
          )}
        />
      </Card>
      <p className="mt-3 text-xs text-muted"><Link href="/templates" className="underline">Manage templates & layouts</Link> • Issued prescriptions cannot be deleted — void or correct them instead.</p>
    </div>
  );
}
