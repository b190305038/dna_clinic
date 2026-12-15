import { Bell, Bot, CheckCheck, ClipboardCheck, KanbanSquare, List, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Link, useLocation } from 'wouter';

import { PatientPicker } from '@/components/forms';
import { confirmDialog } from '@/components/overlays';
import { DeptBadge, REVIEW_META, RecordDrawer, RecordFormModal, ReviewBadge, ReviewPanel, recordFormHref, recordTitle, userDepartments } from '@/components/records';
import { FilterSelect, Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Table, Tabs, Textarea } from '@/components/ui';
import { KINDS } from '@/lib/kinds';
import { cn, fmtDate, fmtDateTime, todayISO } from '@/lib/utils';
import { reviewAI, saveTask } from '@/store/actions';
import { can, currentUser, db, useDB } from '@/store/db';
import type { AIOutput, ClinicalRecord, Notice, ReviewStatus, Task } from '@/store/types';
import { Crumbs } from './RecordsPage';
import { STATUS } from '@/lib/status';

// ---------------- tasks ----------------
const STATUSES = (Object.keys(STATUS.task) as Task['status'][]).map((value) => ({ value, ...STATUS.task[value] }));
const PRIORITY_TONE = { low: 'slate', medium: 'blue', high: 'amber', urgent: 'red' } as const;

function blankTask(): Task {
  return { id: '', title: '', description: '', status: 'todo', priority: 'medium', createdBy: '', createdAt: '' };
}

function TaskModal({ task, onClose }: { task: Task; onClose: () => void }) {
  const s = useDB();
  const [t, setT] = useState(task);
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(t) !== JSON.stringify(task);
  const set = <K extends keyof Task>(k: K, v: Task[K]) => setT((x) => ({ ...x, [k]: v }));
  const close = async () => {
    if (dirty && !(await confirmDialog({ title: 'Discard changes?', message: 'You have unsaved changes to this task.', confirmLabel: 'Discard', danger: true }))) return;
    onClose();
  };
  const save = async () => {
    if (busy) return;
    if (t.title.trim().length < 3) {
      setErr('Enter a title (at least 3 characters).');
      document.getElementById('task-title')?.focus();
      return;
    }
    setBusy(true);
    try {
      await new Promise((r) => setTimeout(r, 250));
      saveTask({ ...t, title: t.title.trim() });
      toast.success(task.id ? 'Task updated' : 'Task created');
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save task');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={close} title={task.id ? 'Edit task' : 'New task'} footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" onClick={save} loading={busy}>Save task</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" required error={err} className="sm:col-span-2"><Input id="task-title" value={t.title} onChange={(e) => { set('title', e.target.value); setErr(undefined); }} aria-invalid={!!err} /></Field>
        <Field label="Description" className="sm:col-span-2"><Textarea rows={3} value={t.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Status"><Select value={t.status} onChange={(e) => set('status', e.target.value as Task['status'])} options={STATUSES.map((x) => ({ value: x.value, label: x.label }))} /></Field>
        <Field label="Priority"><Select value={t.priority} onChange={(e) => set('priority', e.target.value as Task['priority'])} options={['low', 'medium', 'high', 'urgent']} /></Field>
        <Field label="Assignee"><Select value={t.assigneeId ?? ''} onChange={(e) => set('assigneeId', e.target.value || undefined)} options={[{ value: '', label: 'Unassigned' }, ...s.users.filter((u) => u.status === 'active').map((u) => ({ value: u.id, label: u.name }))]} /></Field>
        <Field label="Due date"><Input type="date" value={t.dueDate ?? ''} onChange={(e) => set('dueDate', e.target.value || undefined)} /></Field>
        <Field label="Department"><Select value={t.department ?? ''} onChange={(e) => set('department', e.target.value || undefined)} options={[{ value: '', label: 'None' }, ...s.departments.map((d) => ({ value: d.id, label: d.name }))]} /></Field>
        <Field label="Patient (optional)"><PatientPicker value={t.patientId} onChange={(id) => set('patientId', id || undefined)} /></Field>
      </div>
    </Modal>
  );
}

export function Tasks() {
  const s = useDB();
  const me = currentUser(s);
  const [view, setView] = useState<'list' | 'board'>('list');
  const [q, setQ] = useState('');
  const [mine, setMine] = useState(false);
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Task | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const manage = can(s, 'tasks.manage');
  useEffect(() => setPage(1), [q, mine, status, priority]);
  const rows = useMemo(() => {
    const qq = q.toLowerCase();
    return s.tasks
      .filter((t) => (!mine || t.assigneeId === me?.id) && (!status || t.status === status) && (!priority || t.priority === priority))
      .filter((t) => !qq || `${t.title} ${t.description}`.toLowerCase().includes(qq))
      .sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) || (a.dueDate ?? '9').localeCompare(b.dueDate ?? '9'));
  }, [s.tasks, q, mine, status, priority, me?.id]);
  const user = (id?: string) => s.users.find((u) => u.id === id)?.name ?? 'Unassigned';
  const patient = (id?: string) => s.patients.find((p) => p.id === id);
  const move = (t: Task, st: Task['status']) => {
    if (!manage || t.status === st) return;
    saveTask({ ...t, status: st });
    toast.success(`Moved to ${STATUSES.find((x) => x.value === st)!.label}`);
  };
  const del = async (t: Task) => {
    if (!(await confirmDialog({ title: 'Delete task?', message: `“${t.title}” will be permanently removed.`, confirmLabel: 'Delete', danger: true }))) return;
    db.remove('tasks', t.id, { audit: `Deleted task “${t.title}”` });
    toast.success('Task deleted');
  };
  const overdue = (t: Task) => t.status !== 'done' && !!t.dueDate && t.dueDate < todayISO();

  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Work' }, { label: 'Tasks' }]} />}
        title="Tasks"
        subtitle={`${s.tasks.filter((t) => t.status !== 'done').length} open • ${s.tasks.filter(overdue).length} overdue`}
        actions={
          <div className="flex gap-2">
            <Tabs size="sm" value={view} onChange={setView} tabs={[{ value: 'list', label: 'List', icon: <List /> }, { value: 'board', label: 'Board', icon: <KanbanSquare /> }]} />
            {manage && <Button variant="primary" icon={<Plus />} onClick={() => setEditing(blankTask())}>New task</Button>}
          </div>
        }
      />
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <SearchInput value={q} onChange={setQ} placeholder="Search tasks" className="w-64" />
        <FilterSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="All statuses" options={[...STATUSES.map((x) => ({ value: x.value, label: x.label }))]} />
        <FilterSelect aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)} placeholder="All priorities" options={['low', 'medium', 'high', 'urgent']} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="accent-brand-700" /> Assigned to me</label>
      </Card>
      {view === 'list' ? (
        <Card>
          {rows.length ? (
            <>
              <Table>
                <thead><tr><th>Task</th><th>Assignee</th><th>Due</th><th>Priority</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {rows.slice((page - 1) * 15, page * 15).map((t) => (
                    <tr key={t.id}>
                      <td>
                        <button className="text-left font-medium hover:underline" onClick={() => manage && setEditing(t)}>{t.title}</button>
                        <div className="flex items-center gap-2 text-xs text-muted">{t.department && <DeptBadge id={t.department} />}{patient(t.patientId) && <Link href={`/patients/${t.patientId}`} className="hover:underline">{patient(t.patientId)!.name}</Link>}</div>
                      </td>
                      <td>{user(t.assigneeId)}</td>
                      <td className={cn(overdue(t) && 'font-semibold text-danger')}>{t.dueDate ? fmtDate(t.dueDate) : '—'}{overdue(t) && ' • overdue'}</td>
                      <td><Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge></td>
                      <td>
                        {manage ? (
                          <Select aria-label={`Status of ${t.title}`} className="h-8 w-36 text-xs" value={t.status} onChange={(e) => move(t, e.target.value as Task['status'])} options={STATUSES.map((x) => ({ value: x.value, label: x.label }))} />
                        ) : <Badge tone={STATUSES.find((x) => x.value === t.status)!.tone}>{STATUSES.find((x) => x.value === t.status)!.label}</Badge>}
                      </td>
                      <td className="text-right">{manage && <Button size="sm" variant="ghost" aria-label="Delete task" icon={<Trash2 />} onClick={() => del(t)} />}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={page} pageSize={15} total={rows.length} onPage={setPage} />
            </>
          ) : <EmptyState title="No tasks match" className="py-12" />}
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {STATUSES.map((col) => {
            const items = rows.filter((t) => t.status === col.value);
            return (
              <div
                key={col.value}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => { const t = s.tasks.find((x) => x.id === drag); if (t) move(t, col.value); setDrag(null); }}
                className="min-h-64 rounded-2xl bg-slate-100/70 p-3"
              >
                <div className="mb-3 flex items-center justify-between px-1"><Badge tone={col.tone} dot>{col.label}</Badge><span className="text-xs text-muted">{items.length}</span></div>
                <div className="space-y-2">
                  {items.map((t) => (
                    <div
                      key={t.id}
                      draggable={manage}
                      onDragStart={() => setDrag(t.id)}
                      onClick={() => manage && setEditing(t)}
                      className={cn('cursor-pointer rounded-xl bg-white p-3 shadow-card ring-1 ring-line hover:ring-brand-300', drag === t.id && 'opacity-50')}
                    >
                      <div className="text-sm font-medium">{t.title}</div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge>
                        {t.department && <DeptBadge id={t.department} />}
                        {t.dueDate && <span className={cn(overdue(t) && 'font-semibold text-danger')}>{fmtDate(t.dueDate, 'dd MMM')}</span>}
                        <span className="ml-auto">{user(t.assigneeId).split(' ').slice(0, 2).join(' ')}</span>
                      </div>
                      {manage && (
                        <Select aria-label="Move task" className="mt-2 h-7 text-xs md:hidden" value={t.status} onClick={(e) => e.stopPropagation()} onChange={(e) => move(t, e.target.value as Task['status'])} options={STATUSES.map((x) => ({ value: x.value, label: x.label }))} />
                      )}
                    </div>
                  ))}
                  {!items.length && <p className="px-1 py-6 text-center text-xs text-muted">Drop tasks here</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {editing && <TaskModal task={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

// ---------------- notifications ----------------
export function visibleNotices(all: Notice[], userId?: string) {
  return all.filter((n) => !n.userId || n.userId === userId).sort((a, b) => b.at.localeCompare(a.at));
}
export function markRead(ids: string[], userId: string) {
  db.patch((s) => ({ notifications: s.notifications.map((n) => (ids.includes(n.id) && !n.readBy.includes(userId) ? { ...n, readBy: [...n.readBy, userId] } : n)) }));
}
const KIND_TONE: Record<Notice['kind'], 'amber' | 'blue' | 'teal' | 'green' | 'violet' | 'slate' | 'red'> = { review: 'amber', task: 'blue', appointment: 'teal', billing: 'green', portal: 'violet', system: 'slate', ai: 'red' };

export function Notifications() {
  const s = useDB();
  const me = currentUser(s)!;
  const [, nav] = useLocation();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  const list = visibleNotices(s.notifications, me.id);
  const unread = list.filter((n) => !n.readBy.includes(me.id));
  const rows = list.filter((n) => (filter === 'all' || !n.readBy.includes(me.id)) && (!kind || n.kind === kind));
  return (
    <div>
      <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Notifications' }]} />}
        title="Notifications"
        subtitle={`${unread.length} unread of ${list.length}`}
        actions={<Button icon={<CheckCheck />} disabled={!unread.length} onClick={() => { markRead(unread.map((n) => n.id), me.id); toast.success('All notifications marked as read'); }}>Mark all read</Button>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={filter} onChange={(v) => { setFilter(v); setPage(1); }} tabs={[{ value: 'all', label: 'All', count: list.length }, { value: 'unread', label: 'Unread', count: unread.length }]} />
        <FilterSelect aria-label="Type" value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }} placeholder="All types" options={Object.keys(KIND_TONE)} />
      </div>
      <Card>
        {rows.length ? (
          <>
            <ul className="divide-y divide-line">
              {rows.slice((page - 1) * 15, page * 15).map((n) => {
                const isUnread = !n.readBy.includes(me.id);
                return (
                  <li key={n.id} className={cn('flex items-start gap-3 px-5 py-3.5', isUnread && 'bg-brand-50/50')}>
                    <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', isUnread ? 'bg-brand-600' : 'bg-transparent')} aria-label={isUnread ? 'Unread' : undefined} />
                    <button
                      className="min-w-0 flex-1 text-left"
                      onClick={() => { markRead([n.id], me.id); if (n.href) nav(n.href); }}
                    >
                      <div className="flex flex-wrap items-center gap-2"><span className={cn('text-sm', isUnread ? 'font-semibold' : 'font-medium')}>{n.title}</span><Badge tone={KIND_TONE[n.kind]}>{n.kind}</Badge></div>
                      <div className="text-sm text-muted">{n.body}</div>
                      <div className="mt-0.5 text-xs text-muted">{fmtDateTime(n.at)}</div>
                    </button>
                    {isUnread ? <Button size="sm" variant="ghost" onClick={() => markRead([n.id], me.id)}>Mark read</Button> : <span className="text-xs text-muted">Read</span>}
                  </li>
                );
              })}
            </ul>
            <Pagination page={page} pageSize={15} total={rows.length} onPage={setPage} />
          </>
        ) : <EmptyState icon={<Bell />} title={filter === 'unread' ? 'You’re all caught up' : 'No notifications'} className="py-12" />}
      </Card>
    </div>
  );
}

// ---------------- my clinical reviews ----------------
type QueueItem = { type: 'record'; r: ClinicalRecord } | { type: 'ai'; a: AIOutput };

export function AIOutputCard({ a, onClose }: { a: AIOutput; onClose?: () => void }) {
  const s = useDB();
  const patient = s.patients.find((p) => p.id === a.patientId);
  const canReview = can(s, 'clinical.review');
  const [amend, setAmend] = useState(a.amendedContent ?? a.content);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-xs">
        <Badge tone="violet"><Bot className="size-3" />AI {a.kind === 'erx' ? 'e-prescription draft' : a.kind}</Badge>
        <Badge>{a.provider}</Badge>
        <Badge>Model: {a.model}</Badge>
        <ReviewBadge review={a.review} />
      </div>
      <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200"><b>Advisory only.</b> Verify every statement against the clinical record. AI output never changes records, orders or prescriptions on its own.</div>
      <div className="text-sm"><span className="text-muted">Patient:</span> {patient?.name ?? '—'} • <span className="text-muted">Context:</span> {a.context} • <span className="text-muted">Generated:</span> {fmtDateTime(a.createdAt)} by {a.createdBy}</div>
      <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-sm ring-1 ring-line">{a.amendedContent ?? a.content}</pre>
      {a.amendedContent && <p className="text-xs text-muted">Showing the clinician-amended version. Original output is kept in the audit history.</p>}
      {a.rxDraft?.length ? (
        <div className="rounded-xl ring-1 ring-line">
          <div className="border-b border-line px-4 py-2 text-sm font-semibold">Draft medicines (not a prescription)</div>
          <ul className="divide-y divide-line text-sm">{a.rxDraft.map((m, i) => <li key={i} className="px-4 py-2">{m.brand} {m.strength} — {m.dose} {m.frequency} {m.duration}</li>)}</ul>
        </div>
      ) : null}
      {a.missing.length > 0 && <div><div className="mb-1 text-sm font-semibold">Missing information</div><ul className="list-disc space-y-0.5 pl-5 text-sm text-muted">{a.missing.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      <div><div className="mb-1 text-sm font-semibold text-danger">Safety warnings</div><ul className="list-disc space-y-0.5 pl-5 text-sm">{a.safety.map((m) => <li key={m}>{m}</li>)}</ul></div>
      {canReview && a.review.status !== 'approved' && (
        <Field label="Amended text (used with “Request amendment”)"><Textarea rows={4} value={amend} onChange={(e) => setAmend(e.target.value)} /></Field>
      )}
      <ReviewPanel
        review={a.review}
        canReview={canReview}
        onDecide={(action, rationale) => {
          reviewAI(a.id, action, rationale, action === 'amendment' ? amend : undefined);
          toast.success(`AI output ${REVIEW_META[action].label.toLowerCase()}`);
          if (action !== 'amendment') onClose?.();
        }}
      />
    </div>
  );
}

export function MyClinicalReviews({ embedded }: { embedded?: boolean } = {}) {
  const s = useDB();
  const scope = userDepartments(s);
  const [status, setStatus] = useState<ReviewStatus | 'all'>('pending');
  const [source, setSource] = useState<'all' | 'records' | 'ai'>('all');
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  const [openRec, setOpenRec] = useState<ClinicalRecord | null>(null);
  const [, nav] = useLocation();
  const [editRec, setEditRec] = useState<ClinicalRecord | null>(null);
  const [openAI, setOpenAI] = useState<AIOutput | null>(null);
  const canReview = can(s, 'clinical.review');

  const items = useMemo<QueueItem[]>(() => {
    const recs: QueueItem[] = s.records
      .filter((r) => r.review && !r.archived && (!r.department || scope.includes(r.department)) && (status === 'all' || r.review.status === status) && (!kind || r.kind === kind))
      .map((r) => ({ type: 'record', r }));
    const ai: QueueItem[] = s.aiOutputs.filter((a) => status === 'all' || a.review.status === status).map((a) => ({ type: 'ai', a }));
    const list = source === 'records' ? recs : source === 'ai' ? ai : [...recs, ...(kind ? [] : ai)];
    return list.sort((x, y) => (y.type === 'record' ? y.r.updatedAt : y.a.createdAt).localeCompare(x.type === 'record' ? x.r.updatedAt : x.a.createdAt));
  }, [s.records, s.aiOutputs, scope, status, source, kind]);
  useEffect(() => setPage(1), [status, source, kind]);
  const counts = (st: ReviewStatus) => s.records.filter((r) => r.review?.status === st && !r.archived && (!r.department || scope.includes(r.department))).length + s.aiOutputs.filter((a) => a.review.status === st).length;
  const patientName = (id?: string) => s.patients.find((p) => p.id === id)?.name ?? '—';
  const live = openRec ? s.records.find((r) => r.id === openRec.id) ?? null : null;
  const liveAI = openAI ? s.aiOutputs.find((a) => a.id === openAI.id) ?? null : null;

  return (
    <div>
      {!embedded && <PageHeader
        breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Work' }, { label: 'My clinical reviews' }]} />}
        title="My clinical reviews"
        subtitle={canReview ? 'Approve, reject or request amendment. Rejections and amendment requests need a rationale; every decision is recorded with reviewer and timestamp.' : 'Your role can view review status but cannot make review decisions.'}
      />}
      <Tabs
        className="mb-4"
        value={status}
        onChange={setStatus}
        tabs={[
          { value: 'pending', label: 'Pending', count: counts('pending') },
          { value: 'amendment', label: 'Amendment requested', count: counts('amendment') },
          { value: 'approved', label: 'Approved', count: counts('approved') },
          { value: 'rejected', label: 'Rejected', count: counts('rejected') },
          { value: 'all', label: 'All' },
        ]}
      />
      <Card className="mb-4 flex flex-wrap gap-3 p-3">
        <FilterSelect aria-label="Source" value={source === 'all' ? '' : source} onChange={(e) => setSource((e.target.value || 'all') as typeof source)} placeholder="Records + AI" options={[{ value: 'records', label: 'Clinical records' }, { value: 'ai', label: 'AI outputs' }]} />
        <FilterSelect aria-label="Record type" value={kind} onChange={(e) => setKind(e.target.value)} placeholder="All record types" options={Object.values(KINDS).filter((k) => k.reviewable).map((k) => ({ value: k.kind, label: k.plural }))} />
      </Card>
      <Card>
        {items.length ? (
          <>
            <Table>
              <thead><tr><th>Item</th><th>Patient</th><th>Department</th><th>Submitted</th><th>Review</th><th /></tr></thead>
              <tbody>
                {items.slice((page - 1) * 15, page * 15).map((it) =>
                  it.type === 'record' ? (
                    <tr key={it.r.id}>
                      <td><div className="font-medium">{recordTitle(it.r)}</div><div className="text-xs text-muted">{KINDS[it.r.kind].label} • {it.r.ref}</div></td>
                      <td>{patientName(it.r.patientId)}</td>
                      <td><DeptBadge id={it.r.department} /></td>
                      <td className="text-muted">{fmtDateTime(it.r.updatedAt)}</td>
                      <td><ReviewBadge review={it.r.review} /></td>
                      <td className="text-right"><Button size="sm" onClick={() => setOpenRec(it.r)}>{canReview && it.r.review?.status === 'pending' ? 'Review' : 'Open'}</Button></td>
                    </tr>
                  ) : (
                    <tr key={it.a.id}>
                      <td><div className="flex items-center gap-1.5 font-medium"><Bot className="size-4 text-violet-600" />AI {it.a.kind === 'erx' ? 'e-Rx draft' : `${it.a.kind} suggestion`}</div><div className="text-xs text-muted">{it.a.context}</div></td>
                      <td>{patientName(it.a.patientId)}</td>
                      <td><DeptBadge id={it.a.department} /></td>
                      <td className="text-muted">{fmtDateTime(it.a.createdAt)}</td>
                      <td><ReviewBadge review={it.a.review} /></td>
                      <td className="text-right"><Button size="sm" onClick={() => setOpenAI(it.a)}>{canReview && it.a.review.status === 'pending' ? 'Review' : 'Open'}</Button></td>
                    </tr>
                  ),
                )}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={15} total={items.length} onPage={setPage} />
          </>
        ) : <EmptyState icon={<ClipboardCheck />} title="Nothing here" description="No items match this review status." className="py-12" />}
      </Card>
      <RecordDrawer record={live} onClose={() => setOpenRec(null)} onEdit={(r) => { setOpenRec(null); if (KINDS[r.kind].formPage) nav(recordFormHref(r.kind, { id: r.id, returnTo: window.location.pathname + window.location.search })); else setEditRec(r); }} />
      {editRec && <RecordFormModal kind={editRec.kind} record={editRec} onClose={() => setEditRec(null)} />}
      {liveAI && (
        <Modal open onClose={() => setOpenAI(null)} title="Review AI output" size="lg">
          <AIOutputCard a={liveAI} onClose={() => setOpenAI(null)} />
        </Modal>
      )}
    </div>
  );
}

