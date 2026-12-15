import { Link } from 'wouter';
import { MainLayout } from '@/components/layout/MainLayout';
import { useStaffAccess } from '@/lib/staff-access';
import { useScopedSnapshot } from '@/hooks/use-specialty-platform';
import { Chip, DeniedState, NO_ACTIONS_NOTE, PageHeader, QueryGate } from '@/components/specialty-platform/shared';
import { EvidenceOverview } from '@/components/specialty-platform/evidence-panel';
import { GateRow, ReadinessBlocks } from '@/components/specialty-platform/views';

function Inner({ staffId }: { staffId: number }) {
  const q = useScopedSnapshot(staffId);
  return (
    <QueryGate query={q} what="Specialty platform readiness">
      {(s) => (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="summary-platform">
            <Chip tone="closed">Authority registration read-only: {String(s.authorityRegistrationReadOnly)}</Chip>
            <Chip tone={s.canPrepare ? 'warn' : 'neutral'}>{s.canPrepare ? 'You may prepare drafts' : 'Read access only'}</Chip>
            <Chip>Patient data included: {String(s.patientDataIncluded)}</Chip>
            <span className="text-muted-foreground">{NO_ACTIONS_NOTE}</span>
          </div>
          <EvidenceOverview evidence={s.evidenceIntake} />
          <Link href="/governance-authority" data-testid="link-governance-authority" className="inline-block text-sm font-medium text-primary underline">Authority evidence intake</Link>
          {s.readiness.length === 0 && <p data-testid="empty-readiness" className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">The server returned no readiness entries for your scope.</p>}
          {s.readiness.map((r) => (
            <section key={r.department} data-testid={`section-${r.department}`} className="space-y-2">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div><h2 className="text-xl font-semibold capitalize">{r.department}</h2><p className="font-mono text-[11px] text-muted-foreground">{r.packVersion}</p></div>
                <Link href={`/specialty-platform/${r.department}`} data-testid={`link-workspace-${r.department}`} className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted">Open configuration workspace</Link>
              </div>
              <GateRow r={r} />
              <ReadinessBlocks r={r} />
            </section>
          ))}
        </div>
      )}
    </QueryGate>
  );
}

export default function SpecialtyPlatform() {
  const { staff } = useStaffAccess();
  return (
    <MainLayout>
      <div className="space-y-5 pb-12" data-testid="page-specialty-platform">
        <PageHeader testId="header-platform" title="Specialty platform readiness" lead="Eleven readiness categories per specialty with the exact evidence still required. Draft counts measure preparation volume and never imply approval." />
        {staff.isDemo ? <DeniedState message="Demo and UAT accounts cannot read the real specialty platform." /> : <Inner key={staff.id} staffId={staff.id} />}
      </div>
    </MainLayout>
  );
}
