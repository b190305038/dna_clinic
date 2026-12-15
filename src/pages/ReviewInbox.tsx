// Review inbox: everything a doctor must review, in one place (audit OV-10) —
// clinical records & AI drafts · diagnostic reports · reports patients brought from outside labs.
import { ClipboardCheck, FileSearch, ScanLine } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';

import { Badge, Button, Card, EmptyState, PageHeader, Table, Tabs } from '@/components/ui';
import { tokenOf } from '@/lib/queue';
import { fmtDate } from '@/lib/utils';
import { can, currentUser, useDB } from '@/store/db';
import { reviewCounts } from '@/lib/reviews';
import { ReportReview } from './investigations/Diagnostics';
import { Crumbs } from './RecordsPage';
import { MyClinicalReviews } from './Work';

type Tab = 'records' | 'diagnostic' | 'brought';

export default function ReviewInbox() {
  const s = useDB();
  const [, nav] = useLocation();
  const q = new URLSearchParams(useSearch());
  const c = reviewCounts(s);
  const tabs = [
    ...(can(s, 'clinical.view') ? [{ value: 'records' as Tab, label: 'Clinical records', icon: <ClipboardCheck />, count: c.records }] : []),
    ...(can(s, 'diagnostics.review') ? [{ value: 'diagnostic' as Tab, label: 'Diagnostic reports', icon: <ScanLine />, count: c.diagnostic }] : []),
    ...(['owner', 'doctor'].includes(currentUser(s)?.role ?? '') ? [{ value: 'brought' as Tab, label: 'Patient-brought reports', icon: <FileSearch />, count: c.brought }] : []),
  ];
  const want = q.get('tab') as Tab | null;
  const [tab, setTab] = useState<Tab>(want && tabs.some((t) => t.value === want) ? want : (tabs.find((t) => t.count) ?? tabs[0])?.value ?? 'records');
  const change = (v: Tab) => { setTab(v); nav(`/reviews?tab=${v}`, { replace: true }); };
  return (
    <div>
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Review inbox' }]} />} title="Review inbox"
        subtitle={`Everything waiting for a clinical decision — ${c.total} item${c.total === 1 ? '' : 's'} pending.`} />
      <Tabs className="mb-5" value={tab} onChange={change} tabs={tabs} />
      {tab === 'records' && <MyClinicalReviews embedded />}
      {tab === 'diagnostic' && <ReportReview embedded />}
      {tab === 'brought' && <BroughtReports />}
    </div>
  );
}

/** Reports patients brought from outside labs, waiting for the doctor at the report-review visit. */
function BroughtReports() {
  const s = useDB();
  const me = currentUser(s);
  const all = me?.role === 'owner';
  const rows = s.reportTracks.filter((t) => t.status === 'received' && (all || t.doctorId === me?.id)).sort((a, b) => (b.tests.find((x) => x.receivedOn)?.receivedOn ?? '').localeCompare(a.tests.find((x) => x.receivedOn)?.receivedOn ?? ''));
  return (
    <Card>
      {rows.length ? (
        <Table>
          <thead><tr><th>Patient</th><th>Tests brought</th><th>Advised</th><th>Visit</th><th /></tr></thead>
          <tbody>
            {rows.map((t) => {
              const p = s.patients.find((x) => x.id === t.patientId);
              const v = t.reviewAppointmentId ? s.appointments.find((a) => a.id === t.reviewAppointmentId) : undefined;
              const rx = s.prescriptions.find((r) => r.id === t.prescriptionId);
              return (
                <tr key={t.id}>
                  <td><Link href={`/patients/${t.patientId}`} className="font-medium hover:underline">{p?.name}</Link><div className="text-xs text-muted">{p?.mrn}</div></td>
                  <td className="max-w-[320px]"><div className="flex flex-wrap gap-1">{t.tests.filter((x) => x.status === 'received').map((x) => <Badge key={x.name} tone="blue">{x.name}{x.result ? `: ${x.result}` : ''}</Badge>)}</div></td>
                  <td className="text-sm">{fmtDate(t.advisedOn)}{rx && <div className="text-xs"><Link href={`/prescriptions/${rx.id}`} className="text-brand-700 hover:underline">{rx.ref}</Link></div>}</td>
                  <td>{v ? <Badge tone="amber">{tokenOf(v)} • {fmtDate(v.date)}</Badge> : '—'}</td>
                  <td className="text-right">{v && <Link href={`/visits/${v.id}`}><Button size="xs" variant="primary">Review in encounter</Button></Link>}</td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      ) : <EmptyState className="py-14" icon={<FileSearch />} title="No patient-brought reports waiting" description="Reports recorded at the front desk appear here until you review them in the encounter." />}
    </Card>
  );
}
