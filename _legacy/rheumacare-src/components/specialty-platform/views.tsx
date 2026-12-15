import { useMemo } from 'react';
import type { SpecialtyPlatformRecord, SpecialtyPlatformSnapshot } from '@workspace/api-client-react';
import { useScopedAudit, type PlatformDepartment } from '@/hooks/use-specialty-platform';
import { Chip, DeniedState, ErrorState, gateTone, LoadingState } from './shared';
import { latestByGroup } from './record-workspace';
import { errStatus } from '@/hooks/use-specialty-platform';

export function GateRow({ r }: { r: SpecialtyPlatformSnapshot['readiness'][number] }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]" data-testid={`gates-${r.department}`}>
      <span className="text-muted-foreground">Authority</span><Chip tone={gateTone(r.authority)}>{r.authority}</Chip>
      <span className="ml-2 text-muted-foreground">Patient care</span><Chip tone={gateTone(r.patientCare)}>{r.patientCare}</Chip>
      <span className="ml-2 text-muted-foreground">Research</span><Chip tone={gateTone(r.research)}>{r.research}</Chip>
    </div>
  );
}

export function ReadinessBlocks({ r, only }: { r: SpecialtyPlatformSnapshot['readiness'][number]; only?: (label: string) => boolean }) {
  const blocks = only ? r.blocks.filter((b) => only(b.label)) : r.blocks;
  return (
    <ol className="divide-y rounded-md border bg-card text-xs">
      {blocks.map((b, i) => (
        <li key={b.label} className="grid gap-1 p-2.5 md:grid-cols-[1.6rem_13rem_1fr_7rem]" data-testid={`block-${r.department}-${i}`}>
          <span className="font-mono text-muted-foreground">{String(i + 1).padStart(2, '0')}</span>
          <div><p className="font-semibold">{b.label}</p>
            <div className="mt-1 flex flex-wrap gap-1"><Chip tone={gateTone(b.status)}>{b.status}</Chip>
              {b.externalInputRequired && <Chip tone="warn">external input</Chip>}
              {b.engineeringComplete && <Chip tone="neutral">build complete</Chip>}</div></div>
          <p className="text-muted-foreground"><span className="font-semibold text-foreground">Required evidence: </span>{b.requiredEvidence}</p>
          <p className="md:text-right" title="Draft revisions are preparation volume, never approval"><span className="font-mono text-base font-semibold">{b.draftRevisions}</span> <span className="text-[10px] uppercase text-muted-foreground">draft revs</span></p>
        </li>
      ))}
    </ol>
  );
}

function Value({ v, name }: { v: unknown; name: string }) {
  if (Array.isArray(v)) {
    if (!v.length) return <span className="text-xs italic text-muted-foreground">Empty list. Nothing configured.</span>;
    return <ul className="space-y-1.5 border-l pl-3">{v.map((x, i) => <li key={i}><Value v={x} name={`${name}[${i}]`} /></li>)}</ul>;
  }
  if (v && typeof v === 'object') {
    return <dl className="space-y-1.5">{Object.entries(v).map(([k, x]) => <div key={k}><dt className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{k}</dt><dd><Value v={x} name={`${name}.${k}`} /></dd></div>)}</dl>;
  }
  if (typeof v === 'boolean') return <label className="inline-flex items-center gap-1.5 text-xs"><input type="checkbox" disabled readOnly checked={v} aria-label={name} />{String(v)}</label>;
  return <input disabled readOnly aria-label={name} value={String(v ?? '')} className="w-full cursor-not-allowed rounded border bg-muted/60 px-2 py-1 text-xs" />;
}

const PREVIEW_GROUPS: { title: string; kinds: string[] }[] = [
  { title: 'Clinical sections and queues (candidate fields)', kinds: ['CLINICAL_SPEC'] },
  { title: 'Order and result configuration', kinds: ['ORDER_RESULT'] },
  { title: 'Follow-up configuration', kinds: ['FOLLOW_UP'] },
  { title: 'Consent configuration', kinds: ['CONSENT'] },
  { title: 'Research protocol and mapping', kinds: ['RESEARCH_PROTOCOL', 'RESEARCH_MAPPING'] },
];

export function ConfigPreview({ department, snapshot }: { department: PlatformDepartment; snapshot: SpecialtyPlatformSnapshot }) {
  const shell = snapshot.shells.find((s) => s.department === department);
  const latest = useMemo(() => latestByGroup(snapshot.records.filter((r) => r.department === department)), [snapshot.records, department]);
  return (
    <div data-testid="preview-gated" className="space-y-4">
      <div role="note" className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-950">
        <strong>Preview of draft configuration only.</strong> Candidate fields and draft medication configuration are not signed care. Every control below is disabled; patient care, signed care and research extraction gates are closed and there are no approved configurations.
      </div>
      {shell && (
        <section className="rounded-md border bg-card p-3" data-testid="shell-sections">
          <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">Candidate shell: {shell.sourceDocument}</h3><Chip tone="neutral">{shell.mode}</Chip>
            <Chip tone={shell.signedCareEnabled ? 'warn' : 'closed'}>{shell.signedCareEnabled ? 'signed care enabled' : 'signed care closed'}</Chip></div>
          <div className="mt-2 grid gap-3 md:grid-cols-2">
            <div><h4 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Sections (non-operational)</h4>
              <ul className="mt-1 space-y-1">{shell.sections.map((s) => (
                <li key={s.label} className="flex items-center justify-between gap-2 rounded border px-2 py-1 text-xs"><span>{s.label}</span>
                  <span className="flex items-center gap-1"><Chip tone="future">{s.state}</Chip>{s.ownerDecisionRequired && <Chip tone="warn">owner decision</Chip>}
                    <button type="button" disabled aria-label={`Open ${s.label}`} className="rounded border px-1.5 text-[10px] opacity-50">Open</button></span></li>))}</ul></div>
            <div><h4 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Candidate integrations</h4>
              <ul className="mt-1 space-y-1">{shell.integrations.map((s) => (
                <li key={s.primitive} className="flex items-center justify-between gap-2 rounded border px-2 py-1 text-xs"><span>{s.primitive} <span className="text-muted-foreground">({s.source})</span></span><Chip tone={s.enabled ? 'warn' : 'closed'}>{s.enabled ? 'enabled' : 'off'}</Chip></li>))}</ul></div>
          </div>
        </section>
      )}
      {PREVIEW_GROUPS.map((g) => {
        const recs: SpecialtyPlatformRecord[] = latest.filter((r) => g.kinds.includes(r.kind));
        return (
          <section key={g.title} data-testid={`preview-${g.kinds[0]}`} className="rounded-md border bg-card p-3">
            <h3 className="text-sm font-semibold">{g.title}</h3>
            {recs.length === 0 ? <p className="mt-1 text-xs italic text-muted-foreground">No draft prepared. No approved configuration exists.</p> : (
              <div className="mt-2 space-y-3">{recs.map((r) => (
                <fieldset key={r.id} disabled className="rounded border border-dashed p-2">
                  <legend className="px-1 text-xs font-semibold">{r.title} <span className="font-mono text-muted-foreground">rev {r.revision}</span> <Chip tone="warn">{r.state}</Chip></legend>
                  <Value v={r.payload} name={r.recordKey} />
                </fieldset>))}</div>)}
          </section>
        );
      })}
    </div>
  );
}

export function AuditList({ department, staffId }: { department: PlatformDepartment; staffId: number }) {
  const q = useScopedAudit(department, staffId);
  if (q.isLoading) return <LoadingState />;
  const s = errStatus(q.error);
  if (s === 401 || s === 403) return <DeniedState message="Audit oversight is limited to administrators. No audit entries are implied." />;
  if (q.error) return <ErrorState error={q.error} what="Audit history" onRetry={() => void q.refetch()} />;
  const rows = q.data ?? [];
  if (!rows.length) return <p data-testid="empty-audit" className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No audit entries recorded for this department yet.</p>;
  return (
    <div className="overflow-x-auto rounded-md border bg-card">
      <table className="w-full text-left text-xs" data-testid="table-audit">
        <thead className="bg-muted text-[10px] uppercase tracking-wider"><tr><th className="p-2">When</th><th>Operation</th><th>Outcome</th><th>Reason</th><th>Actor</th><th>Record</th></tr></thead>
        <tbody>{rows.map((a) => (
          <tr key={a.id} className="border-t"><td className="p-2 font-mono">{new Date(a.occurredAt).toLocaleString()}</td><td>{a.operation}</td><td><Chip tone={/denied|reject|block/i.test(a.outcome) ? 'closed' : 'neutral'}>{a.outcome}</Chip></td><td>{a.reasonCode}</td><td className="font-mono">{a.actorId ?? 'n/a'}</td><td className="max-w-[10rem] truncate font-mono">{a.recordId ?? 'n/a'}</td></tr>))}</tbody>
      </table>
    </div>
  );
}
