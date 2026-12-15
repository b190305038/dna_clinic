import { useState } from 'react';
import { Link } from 'wouter';
import { MainLayout } from '@/components/layout/MainLayout';
import { useStaffAccess } from '@/lib/staff-access';
import { PLATFORM_DEPARTMENTS, useScopedSnapshot, type PlatformDepartment } from '@/hooks/use-specialty-platform';
import { Chip, DeniedState, NO_ACTIONS_NOTE, PageHeader, QueryGate, ReadOnlyBanner } from '@/components/specialty-platform/shared';
import { GateRow, ReadinessBlocks } from '@/components/specialty-platform/views';
import { RecordWorkspace } from '@/components/specialty-platform/record-workspace';
import { schemaEntries, propKind, type JsonSchema } from '@/components/specialty-platform/schema-form';
import { confirmEvidenceLeave } from '@/lib/evidence-leave-guard';

const KINDS = ['AUTHORITY' as const];

function Inner({ staffId }: { staffId: number }) {
  const q = useScopedSnapshot(staffId);
  const [enabled, setEnabled] = useState(false);
  const [dept, setDept] = useState<PlatformDepartment>('cardiology');
  return (
    <QueryGate query={q} what="Authority evidence">
      {(s) => {
        const authority = s.templates.find((t) => t.kind === 'AUTHORITY');
        const participant = s.templates.find((t) => t.kind === 'PARTICIPANT');
        return (
          <div className="space-y-6">
            <ReadOnlyBanner>Authority registration is read-only{s.authorityRegistrationReadOnly ? ' (server enforced)' : ''}. Evidence intake records references for later independent verification; this screen cannot confer authority. {NO_ACTIONS_NOTE}</ReadOnlyBanner>
            <section className="grid gap-4 md:grid-cols-2" data-testid="section-model">
              {[authority, participant].map((t) => t && (
                <div key={t.kind} className="rounded-md border bg-card p-3" data-testid={`model-${t.kind}`}>
                  <h2 className="text-sm font-semibold">{t.kind} source model</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-1"><span className="text-[10px] uppercase text-muted-foreground">Future states (read-only):</span>{t.lifecycleStates.map((x) => <Chip key={x} tone="future">{x}</Chip>)}{!t.operational && <Chip tone="closed">non-operational</Chip>}</div>
                  <ul className="mt-2 space-y-0.5 text-xs">{schemaEntries(t.schema as JsonSchema).map(([n, p]) => (
                    <li key={n} className="flex justify-between gap-2"><span className="font-mono">{n}</span><span className="text-muted-foreground">{propKind(p)}{((t.schema as JsonSchema).required ?? []).includes(n) ? ' / required' : ''}</span></li>))}</ul>
                </div>
              ))}
            </section>
            <section className="space-y-4">
              <h2 className="text-xl font-semibold">Evidence still needed</h2>
              {s.readiness.map((r) => (
                <div key={r.department} className="space-y-1.5"><h3 className="text-sm font-semibold capitalize">{r.department}</h3><GateRow r={r} />
                  <ReadinessBlocks r={r} only={(l) => /authority|participant|eligib|owner|governance/i.test(l)} /></div>
              ))}
            </section>
            <section className="space-y-3 rounded-lg border bg-muted/30 p-4" data-testid="section-intake">
              <h2 className="text-xl font-semibold">Draft evidence intake</h2>
              {!s.canPrepare ? <p data-testid="text-intake-readonly" className="text-sm text-muted-foreground">Intake is read-only for your account. Only real administrators may prepare drafts.</p> : !enabled ? (
                <div><p className="text-sm text-muted-foreground">Intake starts read-only. Enabling it allows DRAFT-level authority evidence references only; it does not verify anyone.</p>
                  <button type="button" data-testid="button-enable-intake" onClick={() => setEnabled(true)} className="mt-2 rounded-md border bg-card px-3 py-1.5 text-sm font-semibold">Enable draft intake</button></div>
              ) : (
                <>
                  <label className="block max-w-xs text-xs font-semibold">Specialty
                    <select data-testid="select-department" value={dept} onChange={(e) => { if (confirmEvidenceLeave()) setDept(e.target.value as PlatformDepartment); }} className="mt-1 w-full rounded-md border bg-card px-2 py-1.5 text-sm">{PLATFORM_DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</select></label>
                  <RecordWorkspace key={`${staffId}:${dept}`} department={dept} staffId={staffId} snapshot={s} kinds={KINDS} onStale={() => void q.refetch()} />
                </>
              )}
            </section>
          </div>
        );
      }}
    </QueryGate>
  );
}

export default function GovernanceAuthority() {
  const { staff } = useStaffAccess();
  return (
    <MainLayout>
      <div className="space-y-5 pb-12" data-testid="page-governance-authority">
        <PageHeader testId="header-authority" title="Governance authority evidence" lead="What real authority needs: source types, states and evidence. Authority remains blocked until independently verified outside this platform." />
        <Link href="/specialty-platform" className="text-sm font-medium text-primary underline">Back to readiness</Link>
        {staff.isDemo ? <DeniedState message="Demo and UAT accounts cannot read real authority evidence." /> : <Inner key={staff.id} staffId={staff.id} />}
      </div>
    </MainLayout>
  );
}
