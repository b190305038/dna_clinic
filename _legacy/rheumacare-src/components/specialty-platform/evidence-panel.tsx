import { useMemo, useState } from 'react';
import type { SpecialistEvidenceReadiness, SpecialistEvidenceTrack, SpecialtyPlatformSnapshot } from '@workspace/api-client-react';
import type { PlatformDepartment } from '@/hooks/use-specialty-platform';
import { Chip } from './shared';
import { RecordWorkspace, latestByGroup } from './record-workspace';
import { DOSSIER_SCOPES, EVIDENCE_KINDS, scopeTracks, seedForItem, seedForWorkItem, seedForKind, type EvidenceSeed } from './evidence-seed';

const isDecisionItem = (i: { kind: string; category: string }) => i.kind === 'OWNER_EVIDENCE' || i.category === 'OWNER_DECISION';
export function evidenceTotals(list: SpecialistEvidenceReadiness[] | undefined) {
  const l = list ?? [];
  return {
    decisions: l.reduce((n, e) => n + (typeof e.decisionCount === 'number' ? e.decisionCount : e.items.filter(isDecisionItem).length), 0),
    // items include owner decisions; they are work items too
    workItems: l.reduce((n, e) => n + e.items.length, 0),
    received: l.reduce((n, e) => n + e.items.filter((i) => i.intakeStatus !== 'MISSING').length, 0),
  };
}

function TrackCard({ t, label }: { t: SpecialistEvidenceTrack | undefined; label: string }) {
  const id = label.toLowerCase().replace(/\s+/g, '-');
  return (
    <section data-testid={`track-${id}`} className="rounded-md border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{label}</h4>
        <div className="flex gap-1"><Chip tone="closed">Readiness {t?.readiness ?? 'BLOCKED'}</Chip><Chip tone="closed" testId={`gate-${id}`}>Gate {t?.gate ?? 'CLOSED'}</Chip></div>
      </div>
      <ul className="mt-2 space-y-1 text-xs">
        {(t?.checks ?? []).map((c) => <li key={c.label} className="flex justify-between gap-2 rounded border px-2 py-1"><span>{c.label}</span><span className="font-mono">not satisfied / {c.status}</span></li>)}
        {!t?.checks?.length && <li className="text-muted-foreground">No checks reported; treated as not satisfied.</li>}
      </ul>
    </section>
  );
}

/** Overview: real totals and three CLOSED summaries. */
export function EvidenceOverview({ evidence }: { evidence: SpecialistEvidenceReadiness[] | undefined }) {
  const missing = !evidence || evidence.length === 0;
  const t = evidenceTotals(evidence);
  return (
    <section data-testid="evidence-overview" className="space-y-2 rounded-md border bg-card p-4">
      <h2 className="text-lg font-semibold">Specialist evidence intake</h2>
      <div className="flex flex-wrap gap-2 text-sm">
        {!missing && <Chip testId="total-decisions">{t.decisions} decisions</Chip>}
        {!missing && <Chip testId="total-work-items">{t.workItems} work items</Chip>}
        <Chip tone={missing ? 'warn' : 'neutral'} testId="status-intake">{missing ? 'Evidence tracker unavailable: the server returned no evidence entries for your scope. Intake status MISSING.' : `${t.received} items with intake received`}</Chip>
      </div>
      <div className="grid gap-2 md:grid-cols-3">
        <div data-testid="summary-care" className="rounded border p-2 text-xs"><b>Patient care</b><div><Chip tone="closed">CLOSED</Chip></div></div>
        <div data-testid="summary-research" className="rounded border p-2 text-xs"><b>Research</b><div><Chip tone="closed">CLOSED</Chip></div></div>
        <div data-testid="summary-real-uat" className="rounded border p-2 text-xs"><b>Real UAT intake</b><div><Chip tone="closed">CLOSED</Chip></div><p className="mt-1 text-muted-foreground">Demo and disposable runs never count.</p></div>
      </div>
    </section>
  );
}

export function EvidencePanel({ department, staffId, snapshot, onStale }: {
  department: PlatformDepartment; staffId: number; snapshot: SpecialtyPlatformSnapshot; onStale: () => Promise<unknown> | void;
}) {
  const ev = snapshot.evidenceIntake?.find((e) => e.department === department);
  const [seed, setSeed] = useState<EvidenceSeed | null>(null);
  const [filter, setFilter] = useState<'all' | 'decisions' | 'work'>('all');
  const packVersion = (snapshot.versionContexts?.[department] ?? snapshot.versions)?.pack;
  const savedKeys = useMemo(() => new Set(latestByGroup(snapshot.records.filter((r) => r.department === department)).map((r) => `${r.kind}/${r.recordKey}`)), [snapshot.records, department]);
  const items = (ev?.items ?? []).filter((i) => filter === 'all' || (filter === 'decisions') === isDecisionItem(i));
  const t = evidenceTotals(ev ? [ev] : []);
  const dossier = (s: string) => ev?.dossiers.find((d) => d.scope === s);
  const statuses: [string, string | undefined][] = [['Source pack', ev?.sourcePackStatus], ['Research evidence', ev?.researchEvidenceStatus], ['Care UAT', ev?.careUatStatus], ['Research UAT', ev?.researchUatStatus]];
  const canPrepare = snapshot.canPrepare;
  return (
    <div className="space-y-5" data-testid="evidence-panel">
      {!ev && <p data-testid="evidence-missing" className="rounded-md border border-dashed border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">Evidence intake status MISSING for {department}. The server returned no evidence readiness; nothing is treated as received.</p>}
      <div className="flex flex-wrap gap-2 text-sm" data-testid="evidence-counts">
        <Chip testId="count-decisions">{t.decisions} decisions</Chip>
        <Chip testId="count-work-items">{t.workItems} work items (including owner decisions)</Chip>
        <Chip>{ev?.verifiedDecisions ?? 0} verified</Chip><Chip>{ev?.completedWorkItems ?? 0} completed</Chip>
      </div>
      <div className="grid gap-2 md:grid-cols-4" data-testid="evidence-statuses">
        {statuses.map(([l, v]) => <div key={l} className="rounded border bg-card p-2 text-xs"><div className="text-muted-foreground">{l}</div><div className="font-mono font-semibold" data-testid={`status-${l.toLowerCase().replace(/\s+/g, '-')}`}>{v ?? 'MISSING'}</div></div>)}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <TrackCard t={ev?.care} label="Care checks" />
        <TrackCard t={ev?.research} label="Research checks" />
      </div>
      <section aria-label="Dossier readiness scopes" data-testid="dossier-scopes">
        <h3 className="text-sm font-bold uppercase tracking-wider">Dossier readiness scopes ({DOSSIER_SCOPES.length})</h3>
        <ul className="mt-2 grid gap-2 md:grid-cols-2">
          {DOSSIER_SCOPES.map((s) => { const d = dossier(s); return (
            <li key={s} data-testid={`dossier-${s}`} className="flex items-center justify-between gap-2 rounded border bg-card p-2 text-xs">
              <span><b>{s}</b><br /><span className="font-mono text-muted-foreground">{d?.status ?? 'MISSING'} / {d?.submittedRevisions ?? 0} revisions</span></span>
              <span className="flex flex-col gap-1">{scopeTracks(s).map((tr) => <button key={tr} type="button" data-testid={`button-dossier-${s}-${tr}`} onClick={() => setSeed(seedForKind('DOSSIER', department, packVersion, s, tr))} className="rounded border px-2 py-1 font-semibold hover:bg-muted">{canPrepare ? 'Prepare' : 'View'} {tr === 'RESEARCH' ? 'research' : 'care'}</button>)}</span>
            </li>); })}
        </ul>
      </section>
      <section aria-label="Package intake" className="flex flex-wrap gap-2" data-testid="package-intake">
        {(['SOURCE_PACK', 'RESEARCH_EVIDENCE', 'CARE_UAT', 'RESEARCH_UAT'] as const).map((k) => (
          <button key={k} type="button" data-testid={`button-kind-${k}`} onClick={() => setSeed(seedForKind(k, department, packVersion))} className="rounded-md border px-3 py-1.5 text-xs font-semibold hover:bg-muted">{k.replace(/_/g, ' ')} intake</button>
        ))}
        <span className="self-center text-[11px] text-muted-foreground">Real UAT intake is locked. Disposable and demo runs never count toward either approval.</span>
      </section>
      <section aria-label="Work-item and decision tracker" data-testid="tracker">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold uppercase tracking-wider">Decision and work-item tracker</h3>
          <div role="group" aria-label="Tracker filter" className="inline-flex overflow-hidden rounded-md border text-xs">
            {([['all', 'All'], ['decisions', 'Decisions'], ['work', 'Work items']] as const).map(([k, l]) => <button key={k} type="button" data-testid={`filter-${k}`} aria-pressed={filter === k} onClick={() => setFilter(k)} className={`px-2.5 py-1 ${filter === k ? 'bg-primary text-primary-foreground' : 'bg-card'}`}>{l}</button>)}
          </div>
        </div>
        <ul className="mt-2 max-h-96 space-y-1 overflow-auto">
          {items.length === 0 && <li data-testid="empty-tracker" className="rounded border border-dashed p-3 text-xs text-muted-foreground">No tracked items to show. Missing intake is not completion.</li>}
          {items.map((i) => (
            <li key={i.id} data-testid={`row-${i.id}`} className="rounded border bg-card p-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span><b className="font-mono">{i.id}</b> <span className="text-muted-foreground">{i.category}</span></span>
                <span className="flex items-center gap-1"><Chip tone="closed">{i.status}</Chip><Chip tone="warn">{i.intakeStatus}</Chip>{savedKeys.has(`${i.kind}/${i.id}`) && <Chip>saved</Chip>}
                  <button type="button" data-testid={`button-select-${i.id}`} onClick={() => setSeed(seedForItem(i, department, packVersion))} className="rounded border px-2 py-1 font-semibold hover:bg-muted">{canPrepare ? 'Prepare evidence' : 'Open read-only'}</button>
                  <button type="button" data-testid={`button-track-${i.id}`} onClick={() => setSeed(seedForWorkItem(i, department))} className="rounded border px-2 py-1 font-semibold hover:bg-muted">Track work item</button></span>
              </div>
              <p className="mt-1">{i.question || i.title}</p>
              <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">{i.kind} / owner {i.ownerStaffId ?? 'unassigned'} / deps {i.dependencies.length} / evidence required {i.requiredEvidence.length} / refs {i.evidenceReferences.length} / v{i.version}</p>
               <details className="mt-1 text-muted-foreground">
                 <summary className="cursor-pointer font-semibold">Dependencies, evidence and blockers</summary>
                 <dl className="mt-1 space-y-1">
                   <div><dt className="font-semibold">Dependencies</dt><dd>{i.dependencies.join('; ')}</dd></div>
                   <div><dt className="font-semibold">Required evidence</dt><dd>{i.requiredEvidence.join('; ')}</dd></div>
                   <div><dt className="font-semibold">Blockers</dt><dd>{i.blockers.join('; ')}</dd></div>
                   <div><dt className="font-semibold">Submitted references (unverified)</dt><dd>{i.evidenceReferences.join('; ') || 'None'}</dd></div>
                   <div><dt className="font-semibold">Linked intake revisions</dt><dd>{i.recordIds.join('; ') || 'None'}</dd></div>
                   <div><dt className="font-semibold">Completion date</dt><dd>{i.completionDate ?? 'Not complete'}</dd></div>
                 </dl>
               </details>
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="Append-only preparation" data-testid="evidence-workspace">
        <h3 className="mb-2 text-sm font-bold uppercase tracking-wider">Append-only preparation</h3>
        <RecordWorkspace department={department} staffId={staffId} snapshot={snapshot} kinds={EVIDENCE_KINDS} seed={seed} onStale={onStale} />
      </section>
    </div>
  );
}
