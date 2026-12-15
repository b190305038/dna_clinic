import { BadgeCheck, CheckCircle2, CircleDashed, FileCheck2, Gavel, Landmark, Lock, MessageSquare, Plus, ShieldAlert, ShieldCheck, Users, XCircle } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { confirmDialog, promptDialog } from '@/components/overlays';
import { Badge, Button, Card, CardHeader, Checkbox, EmptyState, Field, Input, Modal, PageHeader, Select, Table, Tabs, Textarea } from '@/components/ui';
import { cn, fmtDate, fmtDateTime, nowISO, todayISO, uid, dayOffset } from '@/lib/utils';
import { can, currentUser, db, useDB } from '@/store/db';
import type { Gate, GateStatus, GovAuthority, GovMeeting, OwnerDecision, SpecialtyGovernance } from '@/store/types';
import { Crumbs } from '../RecordsPage';

type GateKey = keyof SpecialtyGovernance['gates'];
const GATES: { key: GateKey; label: string; desc: string }[] = [
  { key: 'engineering', label: 'Engineering', desc: 'Acceptance tests and technical sign-off' },
  { key: 'owner', label: 'Institutional owner', desc: 'Decision by a verified institutional authority' },
  { key: 'clinical', label: 'Clinical safety', desc: 'Department clinical lead approval' },
  { key: 'privacy', label: 'Privacy', desc: 'Privacy impact assessment approved' },
  { key: 'uat', label: 'Witnessed UAT', desc: 'User acceptance testing with an independent witness' },
];
const GATE_META: Record<GateStatus, { label: string; tone: 'slate' | 'amber' | 'green' | 'red' | 'violet'; icon: ReactNode }> = {
  'not-started': { label: 'Not started', tone: 'slate', icon: <CircleDashed className="size-3" /> },
  pending: { label: 'Pending', tone: 'amber', icon: <CircleDashed className="size-3" /> },
  approved: { label: 'Approved', tone: 'green', icon: <CheckCircle2 className="size-3" /> },
  rejected: { label: 'Rejected', tone: 'red', icon: <XCircle className="size-3" /> },
  blocked: { label: 'Blocked', tone: 'violet', icon: <Lock className="size-3" /> },
};
const STATE_TONE = { planned: 'slate', 'in-development': 'blue', demo: 'amber', pilot: 'violet', released: 'green' } as const;
const GOV_NOTE = 'This workspace records decisions made by people with verified authority. It never approves anything by itself and never infers authority.';

function GateBadge({ g }: { g: Gate }) {
  const m = GATE_META[g.status];
  return <Badge tone={m.tone}>{m.icon}{m.label}</Badge>;
}
const verifiedAuthorities = (list: GovAuthority[]) => list.filter((a) => a.verification === 'verified' && (!a.effectiveTo || a.effectiveTo >= todayISO()));
const releaseReady = (sp: SpecialtyGovernance) => GATES.every((g) => sp.gates[g.key].status === 'approved');
const crumbs = (items: { label: string; href?: string }[]) => <Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Governance', href: '/specialty-platform' }, ...items]} />;

function GovNotice() {
  return <div role="note" className="mb-5 flex items-start gap-2 rounded-xl bg-slate-100 px-4 py-3 text-sm text-ink ring-1 ring-line"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-700" />{GOV_NOTE}</div>;
}

// ---------------- platform overview ----------------
export function SpecialtyPlatform() {
  const s = useDB();
  const [, nav] = useLocation();
  return (
    <div>
      <PageHeader breadcrumb={crumbs([{ label: 'Specialty platform' }])} title="Specialty platform" subtitle="Release state, workflow packs and governance gates for each department." actions={<Button onClick={() => nav('/governance-readiness')}>Readiness matrix</Button>} />
      <GovNotice />
      <div className="grid gap-5 lg:grid-cols-3">
        {s.specialties.map((sp) => {
          const d = s.departments.find((x) => x.id === sp.id);
          const approved = GATES.filter((g) => sp.gates[g.key].status === 'approved').length;
          return (
            <Card key={sp.id} className="flex flex-col">
              <CardHeader title={<span className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: d?.color }} />{d?.name}</span>} subtitle={`${sp.workflowPacks.length} workflow packs`} actions={<Badge tone={STATE_TONE[sp.state]}>{sp.state}</Badge>} />
              <div className="flex-1 space-y-2 p-5">
                {GATES.map((g) => <div key={g.key} className="flex items-center justify-between text-sm"><span>{g.label}</span><GateBadge g={sp.gates[g.key]} /></div>)}
                <div className="pt-2 text-xs text-muted">{approved}/{GATES.length} gates approved • {sp.blockedCapabilities.length} blocked capabilities</div>
              </div>
              <div className="border-t border-line p-4"><Button className="w-full" onClick={() => nav(`/specialty-platform/${sp.id}`)}>Open</Button></div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ---------------- gate decision ----------------
function GateModal({ sp, gate, onClose }: { sp: SpecialtyGovernance; gate: GateKey; onClose: () => void }) {
  const s = useDB();
  const me = currentUser(s)!;
  const cur = sp.gates[gate];
  const auths = verifiedAuthorities(s.govAuthorities);
  const [status, setStatus] = useState<GateStatus>(cur.status);
  const [authorityId, setAuthorityId] = useState(cur.authorityId ?? '');
  const [ref, setRef] = useState(cur.ref ?? '');
  const [note, setNote] = useState(cur.note ?? '');
  const needsAuthority = status === 'approved' || status === 'rejected';
  const save = () => {
    if (needsAuthority && !authorityId) return toast.error('Approval or rejection must reference a verified authority.');
    if (needsAuthority && ref.trim().length < 3) return toast.error('Enter the decision document reference.');
    if (status === 'approved' && gate === 'uat' && !sp.demoUat.some((u) => u.witness)) return toast.error('No witnessed UAT run is recorded. Demo-UAT does not satisfy this gate.');
    const g: Gate = { status, authorityId: authorityId || undefined, ref: ref.trim() || undefined, note: note.trim() || undefined, decidedBy: needsAuthority ? me.name : cur.decidedBy, at: nowISO() };
    db.update('specialties', sp.id, { gates: { ...sp.gates, [gate]: g } }, { action: status === 'approved' ? 'approve' : 'update', audit: `Gate ${gate} for ${sp.id} set to ${status}${ref ? ` (${ref})` : ''}` });
    toast.success('Gate updated');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={`${GATES.find((g) => g.key === gate)!.label} gate`} description="Record a decision exactly as made by the authority. The system does not decide." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Record</Button></>}>
      <div className="space-y-4">
        <Field label="Status"><Select value={status} onChange={(e) => setStatus(e.target.value as GateStatus)} options={Object.keys(GATE_META).map((k) => ({ value: k, label: GATE_META[k as GateStatus].label }))} /></Field>
        {needsAuthority && !auths.length && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900 ring-1 ring-red-200">No verified authority exists. Verify an authority in <Link href="/governance-authority" className="font-semibold underline">Authority</Link> first.</div>}
        <Field label="Deciding authority" required={needsAuthority}><Select value={authorityId} onChange={(e) => setAuthorityId(e.target.value)} options={[{ value: '', label: auths.length ? 'Select…' : 'No verified authorities' }, ...auths.map((a) => ({ value: a.id, label: `${a.ownerName} — ${a.role}` }))]} disabled={!auths.length} /></Field>
        <Field label="Decision document reference" required={needsAuthority}><Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="e.g. Board minute 2026/14" /></Field>
        <Field label="Note"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

// ---------------- specialty detail ----------------
export function SpecialtyDetail({ id }: { id: string }) {
  const s = useDB();
  const me = currentUser(s)!;
  const [tab, setTab] = useState<'gates' | 'packs' | 'evidence' | 'tests'>('gates');
  const [gate, setGate] = useState<GateKey | null>(null);
  const sp = s.specialties.find((x) => x.id === id);
  const d = s.departments.find((x) => x.id === id);
  if (!sp || !d) return <EmptyState className="mt-16" title="Department not found" />;
  const manage = can(s, 'governance.manage');
  const up = (patch: Partial<SpecialtyGovernance>, msg: string) => db.update('specialties', sp.id, patch, { audit: msg });

  const addEvidence = async () => {
    const title = await promptDialog({ title: 'Add evidence', message: 'Record a document that exists outside the system (title — reference).', confirmLabel: 'Add', input: { label: 'Title and reference, e.g. “PIA draft — PIA-0.2”', required: true, minLength: 5 } });
    if (!title) return;
    const [t, r] = title.split(/\s+—\s+|\s+-\s+/);
    up({ evidence: [...sp.evidence, { id: uid('ev'), title: t, ref: r ?? '', type: 'Document', at: nowISO(), by: me.name }] }, `Added evidence “${t}” to ${d.name}`);
  };
  const addUat = async () => {
    const scenario = await promptDialog({ title: 'Record demo-UAT run', message: 'Demo-UAT uses demo data. Witnessed UAT requires an independent witness name.', confirmLabel: 'Record', input: { label: 'Scenario', required: true, minLength: 5 } });
    if (!scenario) return;
    const witness = await promptDialog({ title: 'Witness (optional)', message: 'Leave blank for an unwitnessed demo run. Enter only a real, present witness.', confirmLabel: 'Save', input: { label: 'Witness name' } });
    up({ demoUat: [...sp.demoUat, { id: uid('du'), at: nowISO(), scenario, result: 'pass', tester: me.name, witness: witness || undefined }] }, `Recorded UAT run “${scenario}” for ${d.name}`);
  };

  return (
    <div>
      <PageHeader
        breadcrumb={crumbs([{ label: 'Specialty platform', href: '/specialty-platform' }, { label: d.name }])}
        title={<span className="flex items-center gap-2">{d.name} <Badge tone={STATE_TONE[sp.state]}>{sp.state}</Badge></span>}
        subtitle={releaseReady(sp) ? 'All gates approved — release may proceed by institutional decision.' : 'Release blocked until every gate is approved by a verified authority.'}
        actions={manage && <Select aria-label="Release state" className="w-44" value={sp.state} onChange={async (e) => {
          const v = e.target.value as SpecialtyGovernance['state'];
          if ((v === 'pilot' || v === 'released') && !releaseReady(sp)) return toast.error('Pilot and release states require every gate to be approved.');
          if (!(await confirmDialog({ title: `Change state to ${v}?`, confirmLabel: 'Change' }))) return;
          up({ state: v }, `${d.name} state changed to ${v}`);
        }} options={['planned', 'in-development', 'demo', 'pilot', 'released']} />}
      />
      <GovNotice />
      <Tabs className="mb-4" value={tab} onChange={setTab} tabs={[{ value: 'gates', label: 'Gates & checklist' }, { value: 'packs', label: 'Workflow packs', count: sp.workflowPacks.length }, { value: 'evidence', label: 'Evidence', count: sp.evidence.length }, { value: 'tests', label: 'Acceptance & UAT', count: sp.acceptanceRuns.length + sp.demoUat.length }]} />
      {tab === 'gates' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Governance gates" icon={<Gavel />} />
            <ul className="divide-y divide-line">
              {GATES.map((g) => {
                const cur = sp.gates[g.key];
                const auth = s.govAuthorities.find((a) => a.id === cur.authorityId);
                return (
                  <li key={g.key} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{g.label}</div>
                      <div className="text-xs text-muted">{g.desc}</div>
                      {(cur.note || auth) && <div className="mt-1 text-xs">{auth && <span className="font-medium">{auth.ownerName} • {cur.ref} • </span>}{cur.note}</div>}
                    </div>
                    <GateBadge g={cur} />
                    {manage && <Button size="sm" variant="ghost" onClick={() => setGate(g.key)}>Update</Button>}
                  </li>
                );
              })}
            </ul>
          </Card>
          <div className="space-y-5">
            <Card>
              <CardHeader title="Readiness checklist" icon={<FileCheck2 />} />
              <div className="space-y-2 p-5">
                {sp.checklist.map((c) => <Checkbox key={c.id} checked={c.done} disabled={!manage} label={c.item} onChange={(v) => up({ checklist: sp.checklist.map((x) => (x.id === c.id ? { ...x, done: v } : x)) }, `Checklist “${c.item}” ${v ? 'done' : 'reopened'} (${d.name})`)} />)}
              </div>
            </Card>
            <Card>
              <CardHeader title="Blocked capabilities" icon={<Lock />} />
              <ul className="space-y-1.5 p-5 text-sm">{sp.blockedCapabilities.map((b) => <li key={b} className="flex items-center gap-2"><Lock className="size-3.5 text-muted" />{b}</li>)}</ul>
            </Card>
          </div>
        </div>
      )}
      {tab === 'packs' && (
        <Card>
          <Table>
            <thead><tr><th>Workflow pack</th><th>Version</th><th>Status</th></tr></thead>
            <tbody>{sp.workflowPacks.map((p) => <tr key={p.name}><td className="font-medium">{p.name}</td><td>v{p.version}</td><td><Badge tone={p.status === 'ready' ? 'green' : p.status === 'draft' ? 'amber' : 'slate'}>{p.status}</Badge></td></tr>)}</tbody>
          </Table>
        </Card>
      )}
      {tab === 'evidence' && (
        <Card>
          <CardHeader title="Evidence register" actions={manage && <Button size="sm" icon={<Plus />} onClick={addEvidence}>Add evidence</Button>} />
          {sp.evidence.length ? (
            <Table>
              <thead><tr><th>Title</th><th>Type</th><th>Reference</th><th>Added</th></tr></thead>
              <tbody>{sp.evidence.map((e) => <tr key={e.id}><td className="font-medium">{e.title}</td><td>{e.type}</td><td className="font-mono text-xs">{e.ref || '—'}</td><td className="text-muted">{fmtDate(e.at)} • {e.by}</td></tr>)}</tbody>
            </Table>
          ) : <EmptyState title="No evidence recorded" className="py-10" />}
        </Card>
      )}
      {tab === 'tests' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Acceptance test runs" />
            {sp.acceptanceRuns.length ? (
              <Table>
                <thead><tr><th>Date</th><th>Suite</th><th>Passed</th><th>Failed</th></tr></thead>
                <tbody>{sp.acceptanceRuns.map((r) => <tr key={r.id}><td>{fmtDateTime(r.at)}</td><td className="font-mono text-xs">{r.suite}</td><td className="text-green-700">{r.passed}</td><td className={cn(r.failed && 'font-semibold text-danger')}>{r.failed}</td></tr>)}</tbody>
              </Table>
            ) : <EmptyState title="No runs recorded" className="py-10" />}
          </Card>
          <Card>
            <CardHeader title="UAT runs" subtitle="Demo-UAT (no witness) does not satisfy the witnessed UAT gate." actions={manage && <Button size="sm" icon={<Plus />} onClick={addUat}>Record run</Button>} />
            {sp.demoUat.length ? (
              <Table>
                <thead><tr><th>Scenario</th><th>Result</th><th>Tester</th><th>Witness</th></tr></thead>
                <tbody>{sp.demoUat.map((u) => <tr key={u.id}><td>{u.scenario}</td><td><Badge tone={u.result === 'pass' ? 'green' : u.result === 'fail' ? 'red' : 'violet'}>{u.result}</Badge></td><td className="text-muted">{u.tester}</td><td>{u.witness ?? <span className="text-xs text-muted">Demo only</span>}</td></tr>)}</tbody>
              </Table>
            ) : <EmptyState title="No UAT runs" className="py-10" />}
          </Card>
        </div>
      )}
      {gate && <GateModal sp={sp} gate={gate} onClose={() => setGate(null)} />}
    </div>
  );
}

// ---------------- readiness matrix ----------------
export function GovernanceReadiness() {
  const s = useDB();
  const [, nav] = useLocation();
  return (
    <div>
      <PageHeader breadcrumb={crumbs([{ label: 'Readiness' }])} title="Governance readiness" subtitle="Every department must pass all five gates before pilot or release." />
      <GovNotice />
      <Card>
        <Table>
          <thead><tr><th>Department</th><th>State</th>{GATES.map((g) => <th key={g.key}>{g.label}</th>)}<th>Checklist</th><th>Ready</th></tr></thead>
          <tbody>
            {s.specialties.map((sp) => (
              <tr key={sp.id} className="cursor-pointer" onClick={() => nav(`/specialty-platform/${sp.id}`)}>
                <td className="font-medium">{s.departments.find((d) => d.id === sp.id)?.name}</td>
                <td><Badge tone={STATE_TONE[sp.state]}>{sp.state}</Badge></td>
                {GATES.map((g) => <td key={g.key}><GateBadge g={sp.gates[g.key]} /></td>)}
                <td>{sp.checklist.filter((c) => c.done).length}/{sp.checklist.length}</td>
                <td>{releaseReady(sp) ? <Badge tone="green">Ready</Badge> : <Badge tone="red">Blocked</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card className="mt-5 p-5">
        <div className="mb-2 flex items-center gap-2 font-semibold"><ShieldAlert className="size-4 text-amber-600" />Patient portal real access</div>
        <p className="text-sm text-muted">Locked until owner, clinical, privacy and witnessed-UAT gates are approved for at least one department. Current: {s.specialties.some(releaseReady) ? 'eligible for institutional decision' : 'locked'}.</p>
      </Card>
    </div>
  );
}

// ---------------- meetings ----------------
export function GovernanceMeeting() {
  const s = useDB();
  const me = currentUser(s)!;
  const manage = can(s, 'governance.manage');
  const [sel, setSel] = useState(s.govMeetings[0]?.id ?? '');
  const [comment, setComment] = useState('');
  const [creating, setCreating] = useState(false);
  const m = s.govMeetings.find((x) => x.id === sel);
  const up = (patch: Partial<GovMeeting>, msg: string) => m && db.update('govMeetings', m.id, patch, { audit: msg });

  const addDecision = async () => {
    const text = await promptDialog({ title: 'Record decision', message: 'Record the decision as agreed in the meeting.', confirmLabel: 'Record', input: { label: 'Decision', required: true, minLength: 10 } });
    if (!text || !m) return;
    up({ decisions: [...m.decisions, { id: uid('gd'), text, version: 1, history: [{ version: 1, text, at: nowISO(), by: me.name }] }] }, `Recorded decision in “${m.title}”`);
  };
  const reviseDecision = async (id: string) => {
    const d = m?.decisions.find((x) => x.id === id);
    if (!d || !m) return;
    const text = await promptDialog({ title: `Revise decision (v${d.version + 1})`, message: `Current: “${d.text}”. Previous versions are kept.`, confirmLabel: 'Save new version', input: { label: 'Revised text', required: true, minLength: 10 } });
    if (!text) return;
    up({ decisions: m.decisions.map((x) => (x.id === id ? { ...x, text, version: x.version + 1, history: [...x.history, { version: x.version + 1, text, at: nowISO(), by: me.name }] } : x)) }, `Revised decision to v${d.version + 1}`);
  };
  const addAction = async () => {
    const text = await promptDialog({ title: 'Add action item', confirmLabel: 'Add', input: { label: 'Action', required: true, minLength: 5 } });
    if (!text || !m) return;
    up({ actions: [...m.actions, { id: uid('ga'), text, owner: me.name, due: dayOffset(14), done: false }] }, `Added action “${text}”`);
  };

  return (
    <div>
      <PageHeader breadcrumb={crumbs([{ label: 'Meetings' }])} title="Governance meetings" subtitle="Decisions are versioned; actions and comments are kept with the meeting record." actions={manage && <Button variant="primary" icon={<Plus />} onClick={() => setCreating(true)}>New meeting</Button>} />
      <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
        <Card className="p-2">
          {s.govMeetings.map((x) => (
            <button key={x.id} onClick={() => setSel(x.id)} className={cn('w-full rounded-xl px-3 py-2.5 text-left hover:bg-slate-50', sel === x.id && 'bg-brand-50')}>
              <div className="text-sm font-medium">{x.title}</div>
              <div className="flex items-center gap-2 text-xs text-muted">{fmtDate(x.date)} <Badge tone={x.status === 'held' ? 'green' : x.status === 'closed' ? 'slate' : 'blue'}>{x.status}</Badge></div>
            </button>
          ))}
        </Card>
        {m ? (
          <div className="space-y-5">
            <Card className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><div className="text-lg font-semibold">{m.title}</div><div className="text-sm text-muted">{fmtDate(m.date)} • Attendees: {m.attendees.join(', ')}</div></div>
                {manage && <Select aria-label="Meeting status" className="w-36" value={m.status} onChange={(e) => up({ status: e.target.value as GovMeeting['status'] }, `Meeting status → ${e.target.value}`)} options={['scheduled', 'held', 'closed']} />}
              </div>
            </Card>
            <Card>
              <CardHeader title="Decisions" icon={<Gavel />} actions={manage && m.status !== 'closed' && <Button size="sm" icon={<Plus />} onClick={addDecision}>Decision</Button>} />
              {m.decisions.length ? (
                <ul className="divide-y divide-line">
                  {m.decisions.map((d) => (
                    <li key={d.id} className="px-5 py-3">
                      <div className="flex items-start gap-3"><Badge tone="blue">v{d.version}</Badge><p className="flex-1 text-sm">{d.text}</p>{manage && m.status !== 'closed' && <Button size="sm" variant="ghost" onClick={() => reviseDecision(d.id)}>Revise</Button>}</div>
                      {d.history.length > 1 && (
                        <details className="mt-1 text-xs text-muted"><summary className="cursor-pointer">Version history ({d.history.length})</summary>
                          <ul className="mt-1 space-y-1 pl-4">{d.history.map((h) => <li key={h.version}>v{h.version} • {fmtDateTime(h.at)} • {h.by}: “{h.text}”</li>)}</ul>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title="No decisions recorded" className="py-8" />}
            </Card>
            <Card>
              <CardHeader title="Actions" actions={manage && <Button size="sm" icon={<Plus />} onClick={addAction}>Action</Button>} />
              {m.actions.length ? (
                <ul className="divide-y divide-line">
                  {m.actions.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                      <Checkbox checked={a.done} disabled={!manage} onChange={(v) => up({ actions: m.actions.map((x) => (x.id === a.id ? { ...x, done: v } : x)) }, `Action “${a.text}” ${v ? 'done' : 'reopened'}`)} />
                      <span className={cn('flex-1', a.done && 'text-muted line-through')}>{a.text}</span>
                      <span className="text-xs text-muted">{a.owner} • due {fmtDate(a.due)}</span>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState title="No actions" className="py-8" />}
            </Card>
            <Card>
              <CardHeader title="Comments" icon={<MessageSquare />} />
              <ul className="space-y-3 p-5">
                {m.comments.map((c) => <li key={c.id} className="text-sm"><span className="font-medium">{c.by}</span> <span className="text-xs text-muted">{fmtDateTime(c.at)}</span><p>{c.text}</p></li>)}
                {!m.comments.length && <li className="text-sm text-muted">No comments yet.</li>}
              </ul>
              {can(s, 'governance.view') && (
                <div className="flex gap-2 border-t border-line p-4">
                  <Input aria-label="Comment" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Add a comment" />
                  <Button disabled={comment.trim().length < 2} onClick={() => { up({ comments: [...m.comments, { id: uid('gc'), by: me.name, at: nowISO(), text: comment.trim() }] }, 'Commented on governance meeting'); setComment(''); }}>Post</Button>
                </div>
              )}
            </Card>
          </div>
        ) : <EmptyState title="Select a meeting" />}
      </div>
      {creating && <NewMeeting onClose={(id) => { setCreating(false); if (id) setSel(id); }} />}
    </div>
  );
}

function NewMeeting({ onClose }: { onClose: (id?: string) => void }) {
  const s = useDB();
  const [title, setTitle] = useState('Clinical governance — monthly');
  const [date, setDate] = useState(todayISO());
  const [attendees, setAttendees] = useState<string[]>([]);
  const save = () => {
    if (title.trim().length < 3) return toast.error('Enter a title');
    const id = uid('gm');
    db.insert('govMeetings', { id, title: title.trim(), date, status: 'scheduled', attendees, decisions: [], actions: [], comments: [] }, { audit: `Scheduled governance meeting “${title}”` });
    toast.success('Meeting scheduled');
    onClose(id);
  };
  return (
    <Modal open onClose={() => onClose()} title="New governance meeting" footer={<><Button onClick={() => onClose()}>Cancel</Button><Button variant="primary" onClick={save}>Schedule</Button></>}>
      <div className="space-y-4">
        <Field label="Title" required><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Attendees">
          <div className="grid grid-cols-2 gap-1">{s.users.filter((u) => u.status === 'active').map((u) => <Checkbox key={u.id} checked={attendees.includes(u.name)} onChange={(v) => setAttendees((a) => (v ? [...a, u.name] : a.filter((x) => x !== u.name)))} label={u.name} />)}</div>
        </Field>
      </div>
    </Modal>
  );
}

// ---------------- authority + owner decisions ----------------
const VER_TONE = { unverified: 'slate', pending: 'amber', verified: 'green', expired: 'red' } as const;

export function GovernanceAuthority() {
  const s = useDB();
  const me = currentUser(s)!;
  const manage = can(s, 'governance.manage');
  const [adding, setAdding] = useState(false);

  const setVerification = async (a: GovAuthority, v: GovAuthority['verification']) => {
    if (v === 'verified') {
      const ref = await promptDialog({ title: `Verify ${a.ownerName}?`, message: 'Only mark verified after you have inspected the original authority document. Enter its reference — this is audited as a critical event.', confirmLabel: 'Mark verified', danger: true, input: { label: 'Authority document reference', required: true, minLength: 5 } });
      if (!ref) return;
      db.update('govAuthorities', a.id, { verification: 'verified', ref }, { action: 'approve', audit: `Authority ${a.ownerName} verified by ${me.name} against “${ref}”` });
    } else db.update('govAuthorities', a.id, { verification: v }, { audit: `Authority ${a.ownerName} set to ${v}` });
  };
  const updDecision = (d: OwnerDecision, patch: Partial<OwnerDecision>, msg: string) => db.update('ownerDecisions', d.id, { ...patch, updatedAt: nowISO() }, { audit: msg });
  const decide = async (d: OwnerDecision, decision: OwnerDecision['decision']) => {
    const auth = s.govAuthorities.find((a) => a.id === d.authorityId);
    if (decision === 'approved') {
      if (auth?.verification !== 'verified') return toast.error('The linked authority is not verified.');
      if (d.eligibility !== 'eligible') return toast.error('Nominee eligibility has not been confirmed.');
      if (d.response !== 'accepted') return toast.error('The nominee has not accepted the assignment.');
      if (!d.evidence.length) return toast.error('Attach evidence of the decision first.');
    }
    const rationale = await promptDialog({ title: `Record ${decision} decision`, message: 'Record the decision made by the authority — not your own.', confirmLabel: 'Record', danger: decision === 'rejected', input: { label: 'Decision reference / rationale', required: true, minLength: 5 } });
    if (!rationale) return;
    updDecision(d, { decision, comments: [...d.comments, { id: uid('oc'), by: me.name, at: nowISO(), text: `Decision recorded: ${decision} — ${rationale}` }] }, `Owner decision ${d.id} recorded as ${decision}: ${rationale}`);
  };

  return (
    <div>
      <PageHeader breadcrumb={crumbs([{ label: 'Authority' }])} title="Authority & owner decisions" subtitle="Institutional authorities must be verified against an original document before any gate can be approved." actions={manage && <Button variant="primary" icon={<Plus />} onClick={() => setAdding(true)}>Add authority</Button>} />
      <GovNotice />
      <Card className="mb-6">
        <CardHeader title="Institutional authorities" icon={<Landmark />} subtitle={`${verifiedAuthorities(s.govAuthorities).length} verified`} />
        <Table>
          <thead><tr><th>Authority</th><th>Institution</th><th>Scope</th><th>Effective</th><th>Reference</th><th>Verification</th></tr></thead>
          <tbody>
            {s.govAuthorities.map((a) => (
              <tr key={a.id}>
                <td><div className="font-medium">{a.ownerName}</div><div className="text-xs text-muted">{a.role}</div></td>
                <td>{a.institution}</td>
                <td>{a.scope}</td>
                <td className="text-xs">{fmtDate(a.effectiveFrom)}{a.effectiveTo ? ` – ${fmtDate(a.effectiveTo)}` : ' –'}</td>
                <td className="max-w-[12rem] truncate text-xs" title={a.ref}>{a.ref || '—'}</td>
                <td>
                  {manage ? (
                    <Select aria-label="Verification" className="h-8 w-32 text-xs" value={a.verification} onChange={(e) => setVerification(a, e.target.value as GovAuthority['verification'])} options={['unverified', 'pending', 'verified', 'expired']} />
                  ) : <Badge tone={VER_TONE[a.verification]}>{a.verification}</Badge>}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Card>
        <CardHeader title="Owner decisions" icon={<Users />} subtitle="Nomination → eligibility → assignment → response → decision" />
        <Table>
          <thead><tr><th>Department</th><th>Nominee</th><th>Authority</th><th>Eligibility</th><th>Response</th><th>Evidence</th><th>Decision</th><th /></tr></thead>
          <tbody>
            {s.ownerDecisions.map((d) => {
              const auth = s.govAuthorities.find((a) => a.id === d.authorityId);
              return (
                <tr key={d.id}>
                  <td>{s.departments.find((x) => x.id === d.department)?.name}<div className="text-xs text-muted">{d.assignment}</div></td>
                  <td>{d.nominee}</td>
                  <td>
                    {manage ? (
                      <Select aria-label="Authority" className="h-8 w-40 text-xs" value={d.authorityId ?? ''} onChange={(e) => updDecision(d, { authorityId: e.target.value || undefined }, `Linked authority on ${d.id}`)} options={[{ value: '', label: 'None' }, ...s.govAuthorities.map((a) => ({ value: a.id, label: `${a.ownerName} (${a.verification})` }))]} />
                    ) : auth ? <span>{auth.ownerName} <Badge tone={VER_TONE[auth.verification]}>{auth.verification}</Badge></span> : '—'}
                  </td>
                  <td>{manage ? <Select aria-label="Eligibility" className="h-8 w-28 text-xs" value={d.eligibility} onChange={(e) => updDecision(d, { eligibility: e.target.value as OwnerDecision['eligibility'] }, `Eligibility on ${d.id} → ${e.target.value}`)} options={['pending', 'eligible', 'ineligible']} /> : d.eligibility}</td>
                  <td>{manage ? <Select aria-label="Response" className="h-8 w-28 text-xs" value={d.response} onChange={(e) => updDecision(d, { response: e.target.value as OwnerDecision['response'] }, `Nominee response on ${d.id} → ${e.target.value}`)} options={['awaiting', 'accepted', 'declined']} /> : d.response}</td>
                  <td>
                    <span className="text-xs">{d.evidence.length} file(s)</span>
                    {manage && <Button size="xs" variant="ghost" onClick={async () => {
                      const name = await promptDialog({ title: 'Attach evidence', message: 'Name of the signed document held on file.', confirmLabel: 'Attach', input: { label: 'Document name', required: true, minLength: 3 } });
                      if (name) updDecision(d, { evidence: [...d.evidence, { id: uid('oe'), name, at: nowISO() }] }, `Evidence “${name}” added to ${d.id}`);
                    }}>Add</Button>}
                  </td>
                  <td><Badge tone={d.decision === 'approved' ? 'green' : d.decision === 'rejected' ? 'red' : 'amber'}>{d.decision}</Badge></td>
                  <td className="text-right">
                    {manage && d.decision === 'pending' && (
                      <div className="flex justify-end gap-1">
                        <Button size="xs" icon={<BadgeCheck />} onClick={() => decide(d, 'approved')}>Approve</Button>
                        <Button size="xs" variant="ghost" onClick={() => decide(d, 'rejected')}>Reject</Button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
      {adding && <AddAuthority onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddAuthority({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ institution: '', ownerName: '', role: '', scope: '', effectiveFrom: todayISO(), ref: '' });
  const save = () => {
    if (!f.institution.trim() || !f.ownerName.trim() || !f.role.trim()) return toast.error('Institution, name and role are required.');
    db.insert('govAuthorities', { id: uid('ga'), ...f, verification: 'unverified' }, { audit: `Added authority ${f.ownerName} (unverified)` });
    toast.success('Authority added as unverified');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="Add institutional authority" description="New authorities start unverified. Verify against the original document afterwards." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Add</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Institution" required className="sm:col-span-2"><Input value={f.institution} onChange={(e) => setF({ ...f, institution: e.target.value })} /></Field>
        <Field label="Name" required><Input value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} /></Field>
        <Field label="Role" required><Input value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} /></Field>
        <Field label="Scope"><Input value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value })} /></Field>
        <Field label="Effective from"><Input type="date" value={f.effectiveFrom} onChange={(e) => setF({ ...f, effectiveFrom: e.target.value })} /></Field>
        <Field label="Document reference" className="sm:col-span-2"><Input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
