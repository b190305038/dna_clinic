import { useState } from 'react';
import { Link, useParams } from 'wouter';
import { MainLayout } from '@/components/layout/MainLayout';
import { useStaffAccess } from '@/lib/staff-access';
import { isPlatformDepartment, useScopedSnapshot, type PlatformDepartment } from '@/hooks/use-specialty-platform';
import { Chip, DeniedState, PageHeader, QueryGate } from '@/components/specialty-platform/shared';
import { AuditList, ConfigPreview, GateRow } from '@/components/specialty-platform/views';
import { EvidencePanel } from '@/components/specialty-platform/evidence-panel';
import { RecordWorkspace } from '@/components/specialty-platform/record-workspace';
import { confirmEvidenceLeave } from '@/lib/evidence-leave-guard';

function Inner({ staffId, department }: { staffId: number; department: PlatformDepartment }) {
  const q = useScopedSnapshot(staffId);
  const [tab, setTab] = useState<'prepare' | 'evidence' | 'preview' | 'audit'>('prepare');
  return (
    <QueryGate query={q} what="Configuration workspace">
      {(s) => {
        const r = s.readiness.find((x) => x.department === department);
        if (!r && !s.shells.some((x) => x.department === department)) return <DeniedState message={`The ${department} workspace is outside your scope.`} />;
        return (
          <div className="space-y-4">
            {r && <GateRow r={r} />}
            <div role="tablist" className="flex gap-1 border-b">
              {([['prepare', 'Preparation and history'], ['evidence', 'Evidence'], ['preview', 'Configuration preview'], ['audit', 'Audit']] as const).map(([k, l]) => (
                <button key={k} role="tab" type="button" aria-selected={tab === k} data-testid={`tab-${k}`} onClick={() => { if (k !== tab && confirmEvidenceLeave()) setTab(k); }} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground'}`}>{l}</button>
              ))}
            </div>
            {tab === 'prepare' && <RecordWorkspace department={department} staffId={staffId} snapshot={s} onStale={() => void q.refetch()} />}
            {tab === 'evidence' && <EvidencePanel department={department} staffId={staffId} snapshot={s} onStale={() => void q.refetch()} />}
            {tab === 'preview' && <ConfigPreview department={department} snapshot={s} />}
            {tab === 'audit' && <AuditList department={department} staffId={staffId} />}
          </div>
        );
      }}
    </QueryGate>
  );
}

export default function SpecialtyPlatformDepartment() {
  const { staff } = useStaffAccess();
  const { department } = useParams<{ department: string }>();
  return (
    <MainLayout>
      <div className="space-y-5 pb-12" data-testid="page-specialty-department">
        <Link href="/specialty-platform" className="text-sm font-medium text-primary underline">All specialties</Link>
        {!isPlatformDepartment(department) ? (
          <DeniedState message="Unknown specialty. Supported: cardiology, neurology, endocrinology." />
        ) : (
          <>
            <PageHeader testId="header-department" title={`${department[0].toUpperCase()}${department.slice(1)} configuration workspace`} lead="Prepare version-checked draft revisions. Preparation is not approval, verification, or release." />
            <Chip tone="closed">Clinical approval UNSATISFIED</Chip>
            {staff.isDemo ? <DeniedState message="Demo and UAT accounts cannot read the real specialty platform." /> : <Inner key={`${staff.id}:${department}`} staffId={staff.id} department={department} />}
          </>
        )}
      </div>
    </MainLayout>
  );
}
