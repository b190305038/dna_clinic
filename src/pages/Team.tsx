import { masterOf } from '@/lib/master';
import { Building2, Layers, Lock, MailPlus, MoreHorizontal, Pencil, Plus, ShieldCheck, Trash2, UserCheck, UserX, Users } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useLocation, useSearch } from 'wouter';

import { ChamberFields } from '@/components/forms';
import { confirmDialog } from '@/components/overlays';
import { Alert, Avatar, Badge, Button, Card, Checkbox, Field, Input, Menu, Modal, PageHeader, Select, Table, Tabs, Textarea } from '@/components/ui';
import { Crumbs } from './RecordsPage';
import { can, currentUser, db, useDB, getDB } from '@/store/db';
import type { Chamber, Department, Permission, RecordKind, Role, RoleDef, User } from '@/store/types';
import { WEEKDAYS } from '@/lib/clinical';
import { CORE_MODULES, DEPT_ICONS, deptIcon, deptModules, deptSpecialtyModules, deptStaff, MODULE_GROUPS, PROFILE_KINDS } from '@/lib/departments';
import { KINDS } from '@/lib/kinds';
import { cn, fmtTime, money, uid } from '@/lib/utils';

const PERM_GROUPS: { title: string; perms: [Permission, string][] }[] = [
  { title: 'Clinical', perms: [['patients.view', 'View patients'], ['patients.manage', 'Register / edit patients'], ['patients.sensitive', 'View restricted history'], ['vitals.record', 'Record vitals & attachments'], ['rx.view', 'View prescriptions'], ['rx.edit', 'Edit prescription drafts'], ['rx.finalize', 'Finalize / sign prescriptions'], ['documents.manage', 'Draft documents'], ['documents.issue', 'Issue certificates']] },
  { title: 'Operations', perms: [['dashboard.view', 'Dashboard'], ['appointments.view', 'View appointments'], ['appointments.manage', 'Book / change appointments'], ['queue.manage', 'Operate queue'], ['messages.view', 'Messages'], ['library.manage', 'Edit clinical library'], ['templates.manage', 'Manage templates']] },
  { title: 'Clinical workflow', perms: [['clinical.view', 'View clinical modules'], ['clinical.manage', 'Create / edit clinical records'], ['clinical.review', 'Approve / reject clinical records'], ['tasks.manage', 'Manage tasks'], ['ai.use', 'Use AI assistant (view)'], ['ai.generate', 'Generate AI suggestions']] },
  { title: 'Patient investigations', perms: [['investigations.view', 'View dashboard, orders, results & history'], ['investigations.order', 'Create / cancel investigation orders'], ['investigations.status', 'Update order & sample status'], ['investigations.result', 'Enter results, baseline & follow-up'], ['investigations.reports', 'Upload / remove reports'], ['investigations.catalogue', 'Manage investigation catalogue'], ['diagnostics.process', 'Diagnostic desk: process tests, findings & reports (physiologist)'], ['diagnostics.review', 'Review diagnostic reports (doctor)']] },
  { title: 'Finance & admin', perms: [['billing.view', 'View billing'], ['billing.manage', 'Invoices & payments'], ['accounts.view', 'View accounts & ledger'], ['accounts.manage', 'Post ledger entries'], ['inventory.manage', 'Manage inventory'], ['reports.view', 'Reports & exports'], ['team.manage', 'Team, clinic & departments'], ['roles.manage', 'Roles & permissions'], ['settings.manage', 'Clinic settings'], ['audit.view', 'Audit log']] },
  { title: 'Research & governance', perms: [['research.view', 'View research'], ['research.manage', 'Manage research data'], ['research.identifiable', 'Export identifiable data'], ['governance.view', 'View governance'], ['governance.manage', 'Record governance decisions']] },
];

/** `embedded`: shown inside Settings → Clinic setup (fixed tab, no URL handling). */
export default function Team({ embedded }: { embedded?: 'staff' | 'roles' | 'clinic' | 'departments' } = {}) {
  const s = useDB();
  const search = useSearch();
  const [, nav] = useLocation();
  const [tab, setTab] = useState<'staff' | 'roles' | 'clinic' | 'departments'>(embedded ?? 'staff');
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editChamber, setEditChamber] = useState<Chamber | null>(null);
  const clinic = s.chambers[0];
  const [editDept, setEditDept] = useState<string | null>(null);

  useEffect(() => {
    if (embedded) return;
    const sp = new URLSearchParams(search);
    const t = sp.get('tab');
    if (t === 'chambers' || t === 'clinic') setTab('clinic');
    if (t === 'departments') setTab('departments');
    if (t === 'departments' && sp.get('edit')) setEditDept(sp.get('edit'));
    else if (sp.get('edit') && clinic) setEditChamber(structuredClone(clinic));
    if (sp.toString()) nav('/team', { replace: true });
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      {!embedded && <PageHeader title="Team, clinic & departments" subtitle={`Staff access, role permissions, clinic settings and the departments inside ${clinic?.name ?? 'the clinic'}.`} />}
      {!embedded && <Tabs
        className="mb-5"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'staff', label: 'Staff', icon: <Users />, count: s.users.length },
          { value: 'roles', label: 'Roles & permissions', icon: <ShieldCheck /> },
          { value: 'clinic', label: 'Clinic', icon: <Building2 /> },
          { value: 'departments', label: 'Departments', icon: <Layers />, count: s.departments.length },
        ]}
      />}
      {tab === 'staff' && <Staff onEdit={setEditUser} />}
      {tab === 'roles' && <RolesMatrix />}
      {tab === 'clinic' && clinic && <ClinicCard c={clinic} onEdit={() => setEditChamber(structuredClone(clinic))} onDepartments={() => setTab('departments')} />}
      {tab === 'departments' && <DepartmentsManager openId={editDept} onOpened={() => setEditDept(null)} />}
      {editUser && <UserModal key={editUser.id || 'new'} value={editUser} onClose={() => setEditUser(null)} />}
      {editChamber && <ChamberModal key={editChamber.id} value={editChamber} onClose={() => setEditChamber(null)} />}
    </div>
  );
}

function ClinicCard({ c, onEdit, onDepartments }: { c: Chamber; onEdit: () => void; onDepartments: () => void }) {
  const s = useDB();
  const open = c.schedule.filter((d) => d.enabled);
  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <Card className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {c.letterhead.showLogo && c.letterhead.logoUrl ? <img src={c.letterhead.logoUrl} alt="" className="size-12 rounded-xl object-contain ring-1 ring-line" /> : <div className="grid size-12 place-items-center rounded-xl text-sm font-bold text-white" style={{ background: c.letterhead.accent }}>{c.letterhead.logoText}</div>}
            <div>
              <div className="text-lg font-semibold">{c.name}</div>
              <div className="text-sm text-muted">{c.address}</div>
              <div className="text-sm text-muted">{c.phone}</div>
            </div>
          </div>
          <Button icon={<Pencil />} onClick={onEdit}>Edit clinic</Button>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5">
          <Badge tone={c.onlineBooking ? 'teal' : 'slate'}>{c.onlineBooking ? 'Online booking' : 'Staff booking only'}</Badge>
          <Badge>{c.slotMinutes}-min slots</Badge>
          <Badge>Booking {c.bookingHorizonDays} days ahead</Badge>
        </div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Fees</dt><dd><b>{money(c.fee)}</b> new • {money(c.followUpFee)} follow-up • {money(c.reportFee)} report</dd></div>
          <div><dt className="text-muted">Clinic hours</dt><dd>{open.map((d) => WEEKDAYS[d.day].slice(0, 3)).join(', ')} • {fmtTime(open[0]?.start)} – {fmtTime(open[0]?.end)}{open[0]?.breakStart ? ` (break ${fmtTime(open[0].breakStart)} – ${fmtTime(open[0].breakEnd)})` : ''}</dd></div>
          <div><dt className="text-muted">Staff</dt><dd>{s.users.filter((u) => u.status !== 'suspended').length} active accounts</dd></div>
          <div><dt className="text-muted">Holidays</dt><dd>{c.holidays.length ? c.holidays.join(', ') : 'None set'}</dd></div>
        </dl>
      </Card>
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between"><div className="font-semibold">Departments in this clinic</div><Button size="sm" variant="ghost" onClick={onDepartments}>Manage</Button></div>
        <ul className="space-y-2">
          {s.departments.map((d) => (
            <li key={d.id} className={cn('flex items-center gap-2 text-sm', !d.active && 'opacity-50')}>
              <span className="size-2.5 rounded-full" style={{ background: d.color }} />
              <span className="font-medium">{d.name}</span>
              <span className="text-xs text-muted">{s.users.filter((u) => !u.departments?.length || u.departments.includes(d.id)).length} staff • {s.patients.filter((p) => p.departments?.includes(d.id)).length} patients</span>
              {!d.active && <Badge>Inactive</Badge>}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

const RESERVED = ['patients', 'appointments', 'queue', 'team', 'settings', 'billing', 'reports', 'records', 'journey', 'tasks', 'notifications', 'new', 'departments'];

function DepartmentsManager({ openId, onOpened }: { openId: string | null; onOpened: () => void }) {
  const s = useDB();
  const [edit, setEdit] = useState<Department | null>(null);
  useEffect(() => {
    if (!openId) return;
    const d = s.departments.find((x) => x.id === openId);
    if (d) setEdit(structuredClone(d));
    onOpened();
  }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps
  const usage = (id: string) => ({
    patients: s.patients.filter((p) => p.departments?.includes(id)).length,
    records: s.records.filter((r) => r.department === id).length,
    appts: s.appointments.filter((a) => a.department === id).length,
  });
  const toggle = async (d: Department) => {
    if (d.active && s.departments.filter((x) => x.active).length === 1) return toast.error('The clinic needs at least one active department');
    if (d.active && !(await confirmDialog({ title: `Deactivate ${d.name}?`, message: 'It disappears from the menu, booking and new records. Existing records stay readable in patient history.', confirmLabel: 'Deactivate' }))) return;
    db.update('departments', d.id, { active: !d.active }, { audit: `${d.active ? 'Deactivated' : 'Activated'} department ${d.name}` });
    toast.success(`${d.name} ${d.active ? 'deactivated' : 'activated'}`);
  };
  const remove = async (d: Department) => {
    const u = usage(d.id);
    if (u.patients + u.records + u.appts > 0) return toast.error('This department has clinical data. Deactivate it instead.');
    if (!(await confirmDialog({ title: `Delete ${d.name}?`, message: 'This department has no patients, records or appointments.', confirmLabel: 'Delete', danger: true }))) return;
    db.remove('departments', d.id, { audit: `Deleted department ${d.name}` });
    db.patch((st) => ({ users: st.users.map((x) => (x.departments?.includes(d.id) ? { ...x, departments: x.departments.filter((y) => y !== d.id) } : x)) }));
    toast.success('Department deleted');
  };
  const blank: Department = { id: '', name: '', short: '', color: '#5B7F6B', description: '', active: true, icon: 'stethoscope', modules: [...CORE_MODULES], roles: [], safetyNote: '' };
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted">Every department runs inside the one clinic and shares its patients, front desk, billing and schedule. Each department chooses the clinical modules it needs; its menu, dashboard, patient list and forms follow those settings. Access = role allowed in the department <b>and</b> staff assigned to it (staff with no department ticked can open every department their role allows).</p>
        <Button variant="primary" icon={<Plus />} onClick={() => setEdit(structuredClone(blank))}>Add department</Button>
      </div>
      <Card>
        <Table>
          <thead><tr><th>Department</th><th>Modules</th><th>Access</th><th>Staff</th><th>Patients</th><th>Records</th><th>Status</th><th /></tr></thead>
          <tbody>
            {s.departments.map((d) => {
              const u = usage(d.id);
              const Icon = deptIcon(d);
              const special = deptSpecialtyModules(d);
              return (
                <tr key={d.id} className={cn(!d.active && 'opacity-60')}>
                  <td>
                    <div className="flex items-center gap-2"><span className="grid size-7 place-items-center rounded-lg text-white" style={{ background: d.color }}><Icon className="size-3.5" /></span><span className="font-medium">{d.name}</span><span className="font-mono text-caption text-muted">{d.short}</span></div>
                    <div className="mt-0.5 max-w-md truncate text-xs text-muted">{d.description}</div>
                  </td>
                  <td className="text-xs">{deptModules(d).length} modules{special.length > 0 && <div className="text-muted">{special.map((k) => KINDS[k].plural).slice(0, 3).join(', ')}{special.length > 3 ? '…' : ''}</div>}</td>
                  <td className="text-xs">{d.roles?.length ? d.roles.map((r) => s.roles.find((x) => x.id === r)?.name ?? r).join(', ') : <span className="text-muted">All roles</span>}</td>
                  <td>{deptStaff(s, d).length}</td><td>{u.patients}</td><td>{u.records}</td>
                  <td><Badge tone={d.active ? 'green' : 'slate'}>{d.active ? 'Active' : 'Inactive'}</Badge></td>
                  <td className="text-right">
                    <Menu
                      trigger={<Button size="icon-sm" variant="ghost" aria-label={`Actions for ${d.name}`}><MoreHorizontal /></Button>}
                      items={[
                        { label: 'Edit settings', icon: <Pencil />, onClick: () => setEdit(structuredClone(d)) },
                        { label: d.active ? 'Deactivate' : 'Activate', icon: d.active ? <UserX /> : <UserCheck />, onClick: () => toggle(d) },
                        { label: 'Delete', icon: <Trash2 />, danger: true, onClick: () => remove(d) },
                      ]}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
      {edit && <DepartmentModal key={edit.id || 'new'} value={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function DepartmentModal({ value, onClose }: { value: Department; onClose: () => void }) {
  const s = useDB();
  const isNew = !value.id;
  const [d, setD] = useState<Department>({ ...value, modules: value.id ? deptModules(value) : value.modules });
  const [section, setSection] = useState<'basics' | 'modules' | 'access'>('basics');
  const [err, setErr] = useState<Record<string, string>>({});
  // staff explicitly assigned to this department (users with no assignment can open every department)
  const [assigned, setAssigned] = useState<string[]>(() => s.users.filter((u) => value.id && u.departments?.includes(value.id)).map((u) => u.id));
  const set = <K extends keyof Department>(k: K, v: Department[K]) => setD((x) => ({ ...x, [k]: v }));
  const modules = d.modules ?? [];
  const toggleKind = (k: RecordKind, on: boolean) => set('modules', on ? [...modules, k] : modules.filter((x) => x !== k));
  const clinicalRoles = s.roles.filter((r) => r.id !== 'owner');
  const doctors = s.users.filter((u) => ['owner', 'doctor'].includes(u.role) && u.status !== 'suspended');

  const save = async () => {
    const e: Record<string, string> = {};
    const name = d.name.trim();
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!name) e.name = 'Name is required';
    else if (s.departments.some((x) => x.id !== d.id && x.name.toLowerCase() === name.toLowerCase())) e.name = 'A department with this name already exists';
    if (!d.short.trim()) e.short = 'Short code is required';
    else if (s.departments.some((x) => x.id !== d.id && x.short.toLowerCase() === d.short.trim().toLowerCase())) e.short = 'Code already in use';
    if (isNew && !e.name && (!slug || RESERVED.includes(slug))) e.name = 'Choose a different name';
    if (!modules.length) e.modules = 'Enable at least one module';
    setErr(e);
    if (e.name || e.short) return setSection('basics');
    if (e.modules) return setSection('modules');
    if (!isNew) {
      const dropped = deptModules(value).filter((k) => !modules.includes(k));
      const affected = s.records.filter((r) => r.department === d.id && dropped.includes(r.kind) && !r.archived).length;
      if (affected && !(await confirmDialog({ title: 'Turn off modules that have records?', message: `${affected} existing record${affected === 1 ? '' : 's'} use the modules you turned off. They stay in patient history but disappear from this department's menu and dashboard.`, confirmLabel: 'Save anyway' }))) return;
    }
    const id = isNew ? (s.departments.some((x) => x.id === slug) ? `${slug}-${uid().slice(0, 4)}` : slug) : d.id;
    const row: Department = { ...d, id, name, short: d.short.trim().toUpperCase(), description: d.description.trim(), safetyNote: d.safetyNote?.trim() || undefined, modules: MODULE_GROUPS.flatMap((g) => g.kinds).filter((k) => modules.includes(k)) };
    if (isNew) {
      db.insert('departments', row, { audit: `Added department ${name}` });
      db.patch((st) => ({ departments: [...st.departments.filter((x) => x.id !== id), ...st.departments.filter((x) => x.id === id)] })); // list new departments last
    } else db.update('departments', id, row, { audit: `Updated department ${name} (${row.modules!.length} modules, roles: ${row.roles?.length ? row.roles.join(', ') : 'all'})` });
    // staff assignment: add / remove this department on restricted accounts only
    const before = s.users.filter((u) => u.departments?.includes(id)).map((u) => u.id);
    const changed = s.users.filter((u) => before.includes(u.id) !== assigned.includes(u.id));
    if (changed.length) {
      db.patch((st) => ({ users: st.users.map((u) => (changed.some((c) => c.id === u.id) ? { ...u, departments: assigned.includes(u.id) ? [...(u.departments ?? []), id] : (u.departments ?? []).filter((x) => x !== id) } : u)) }));
      db.logAudit('update', 'users', `Department access for ${name}: ${changed.map((u) => `${u.name} ${assigned.includes(u.id) ? '+' : '−'}`).join(', ')}`, id);
    }
    toast.success(isNew ? `${name} added to the clinic` : 'Department settings saved', { description: isNew ? 'It now appears in the menu for staff with access.' : undefined });
    onClose();
  };

  const Preview = deptIcon(d);
  return (
    <Modal open onClose={onClose} size="xl" title={isNew ? 'Add department' : `${value.name} settings`} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>{isNew ? 'Add department' : 'Save settings'}</Button></>}>
      <Tabs className="mb-4" value={section} onChange={setSection} tabs={[{ value: 'basics', label: 'Basics' }, { value: 'modules', label: 'Clinical modules', count: modules.length }, { value: 'access', label: 'Access & team' }]} />
      {section === 'basics' && (
        <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
          <Field label="Department name" required error={err.name}><Input autoFocus value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Cardiology" /></Field>
          <Field label="Short code" required error={err.short}><Input value={d.short} maxLength={8} onChange={(e) => set('short', e.target.value.toUpperCase())} placeholder="CARD" /></Field>
          <Field label="Description" className="sm:col-span-2"><Textarea rows={2} value={d.description} onChange={(e) => set('description', e.target.value)} placeholder="What this department treats" /></Field>
          <Field label="Icon">
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(DEPT_ICONS).map(([key, { icon: I, label }]) => (
                <button key={key} type="button" title={label} aria-label={label} aria-pressed={d.icon === key} onClick={() => set('icon', key)} className={cn('grid size-9 place-items-center rounded-lg ring-1 ring-line', d.icon === key ? 'text-white ring-0' : 'text-slate-500 hover:bg-slate-50')} style={d.icon === key ? { background: d.color } : undefined}><I className="size-4" /></button>
              ))}
            </div>
          </Field>
          <Field label="Colour"><div className="flex items-center gap-2"><Input type="color" className="h-9 w-16 p-1" value={d.color} onChange={(e) => set('color', e.target.value)} /><span className="grid size-9 place-items-center rounded-lg text-white" style={{ background: d.color }}><Preview className="size-4" /></span></div></Field>
          <Field label="Safety note on dashboard" className="sm:col-span-2" hint="e.g. what the software must never calculate or decide in this specialty"><Textarea rows={2} value={d.safetyNote ?? ''} onChange={(e) => set('safetyNote', e.target.value)} /></Field>
          <Checkbox checked={d.active} onChange={(v) => set('active', v)} label="Active (shown in menu, booking and forms)" />
        </div>
      )}
      {section === 'modules' && (
        <div className="space-y-4">
          <p className="text-sm text-muted">Pick the information this department records. The menu shows its specialty modules; the dashboard, patient tabs and record forms use all enabled modules. A profile module (Cancer journey, Nephrology profile) adds its columns to the department patient list.</p>
          {err.modules && <Alert tone="red">{err.modules}</Alert>}
          {MODULE_GROUPS.map((g) => {
            const on = g.kinds.filter((k) => modules.includes(k)).length;
            return (
              <div key={g.id} className="rounded-xl border border-line p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-semibold">{g.title} <span className="font-normal text-muted">({on}/{g.kinds.length})</span></span>
                  <Button size="xs" variant="ghost" onClick={() => set('modules', on === g.kinds.length ? modules.filter((k) => !g.kinds.includes(k)) : [...new Set([...modules, ...g.kinds])])}>{on === g.kinds.length ? 'Clear' : 'Select all'}</Button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {g.kinds.map((k) => (
                    <div key={k} className="rounded-lg p-1.5 hover:bg-slate-50"><Checkbox checked={modules.includes(k)} onChange={(v) => toggleKind(k, v)} label={<span className="font-medium">{KINDS[k].plural}{PROFILE_KINDS.includes(k) && <Badge tone="blue" className="ml-1.5">Profile</Badge>}</span>} description={KINDS[k].description} /></div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {section === 'access' && (
        <div className="space-y-5">
          <Field label="Roles allowed in this department" hint="None ticked = every role. The clinic owner always has access.">
            <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">{clinicalRoles.map((r) => <Checkbox key={r.id} checked={(d.roles ?? []).includes(r.id)} onChange={(v) => set('roles', v ? [...(d.roles ?? []), r.id] : (d.roles ?? []).filter((x) => x !== r.id))} label={r.name} />)}</div>
          </Field>
          <Field label="Head of department"><Select value={d.headId ?? ''} onChange={(e) => set('headId', e.target.value || undefined)} placeholder="Not set" options={doctors.map((u) => ({ value: u.id, label: `${u.name}${u.specialty ? ` — ${u.specialty}` : ''}` }))} /></Field>
          <div>
            <div className="mb-1 text-label font-medium">Staff</div>
            <p className="mb-2 text-xs text-muted">Tick to assign. Staff marked “All departments” have no restriction; restrict them from Staff → Edit.</p>
            <div className="divide-y divide-line rounded-xl border border-line">
              {s.users.filter((u) => u.status !== 'suspended').map((u) => {
                const roleOk = u.role === 'owner' || !d.roles?.length || d.roles.includes(u.role);
                const unrestricted = u.role === 'owner' || !u.departments?.length;
                return (
                  <div key={u.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <Avatar name={u.name} size="sm" />
                    <div className="min-w-0 flex-1"><div className="font-medium">{u.name}</div><div className="text-xs text-muted">{s.roles.find((r) => r.id === u.role)?.name}</div></div>
                    {!roleOk ? <Badge tone="slate">Role not allowed</Badge> : unrestricted ? <Badge tone="green">All departments</Badge> : <Checkbox checked={assigned.includes(u.id)} onChange={(v) => setAssigned((a) => (v ? [...a, u.id] : a.filter((x) => x !== u.id)))} label="Assigned" />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Staff({ onEdit }: { onEdit: (u: User) => void }) {
  const s = useDB();
  const me = currentUser(s);
  const blank: User = { id: '', name: '', email: '', phone: '', role: 'assistant', chamberIds: [s.session.chamberId], status: 'invited', mfa: false };
  const setStatus = async (u: User, status: User['status']) => {
    if (u.id === me?.id) return toast.error('You cannot change your own access.');
    if (status === 'suspended' && !(await confirmDialog({ title: `Suspend ${u.name}?`, message: 'They will be signed out and cannot sign in until re-activated.', danger: true, confirmLabel: 'Suspend' }))) return;
    db.update('users', u.id, { status }, { action: 'access', audit: `${status === 'active' ? 'Activated' : 'Suspended'} ${u.name}` });
    toast.success(`${u.name} ${status === 'active' ? 'activated' : 'suspended'}`);
  };
  return (
    <Card>
      <div className="flex justify-end border-b border-line p-4"><Button variant="primary" icon={<MailPlus />} onClick={() => onEdit(blank)}>Invite staff</Button></div>
      <Table>
        <thead><tr><th>Member</th><th>Role</th><th>Departments</th><th>MFA</th><th>Status</th><th /></tr></thead>
        <tbody>
          {s.users.map((u) => (
            <tr key={u.id}>
              <td><div className="flex items-center gap-3"><Avatar name={u.name} /><div><div className="font-medium">{u.name} {u.id === me?.id && <Badge tone="teal">You</Badge>}</div><div className="text-xs text-muted">{u.email} • {u.phone}</div></div></div></td>
              <td>{s.roles.find((r) => r.id === u.role)?.name}{u.regNo && <div className="text-xs text-muted">{u.regBody} {u.regNo} • {u.verification === 'verified' ? '✓ verified' : u.verification}</div>}</td>
              <td className="text-xs">{u.departments?.length ? u.departments.map((d) => s.departments.find((x) => x.id === d)?.name ?? d).join(', ') : <span className="text-muted">All departments</span>}</td>
              <td>{u.mfa ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>}</td>
              <td><Badge tone={u.status === 'active' ? 'green' : u.status === 'invited' ? 'blue' : 'red'} dot>{u.status}</Badge></td>
              <td>
                <Menu trigger={<Button variant="ghost" size="icon-sm" aria-label="Actions"><MoreHorizontal /></Button>} items={[
                  { label: 'Edit', icon: <Pencil />, onClick: () => onEdit(structuredClone(u)) },
                  u.status === 'invited' && { label: 'Resend invitation', icon: <MailPlus />, onClick: () => toast.success(`Invitation re-sent to ${u.email}`) },
                  u.status !== 'active' && u.status !== 'invited' && { label: 'Activate', icon: <UserCheck />, onClick: () => setStatus(u, 'active') },
                  u.status === 'active' && { label: 'Suspend access', icon: <UserX />, danger: true, onClick: () => setStatus(u, 'suspended') },
                  u.status === 'invited' && { label: 'Revoke invitation', icon: <Trash2 />, danger: true, onClick: async () => { if (await confirmDialog({ title: 'Revoke this invitation?', danger: true, confirmLabel: 'Revoke' })) db.remove('users', u.id, { audit: `Revoked invitation of ${u.email}` }); } },
                ]} />
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Card>
  );
}

function UserModal({ value, onClose }: { value: User; onClose: () => void }) {
  const s = useDB();
  const [u, setU] = useState(value);
  const set = <K extends keyof User>(k: K, v: User[K]) => setU({ ...u, [k]: v });
  const isDoc = ['owner', 'doctor'].includes(u.role);
  const save = () => {
    if (!u.name.trim() || !/^\S+@\S+\.\S+$/.test(u.email)) return toast.error('Name and a valid email are required');
    if (isDoc && !u.regNo) return toast.error('Doctors need a registration number');
    if (s.users.some((x) => x.email === u.email && x.id !== u.id)) return toast.error('Email already used');
    if (u.id) {
      if (value.role !== u.role) db.logAudit('permission', 'users', `Changed role of ${u.name}: ${value.role} → ${u.role}`, u.id);
      db.update('users', u.id, u, { audit: `Updated staff ${u.name}` });
      toast.success('Saved');
    } else {
      db.insert('users', { ...u, id: uid('u'), status: 'invited', verification: isDoc ? 'pending' : undefined, signatureText: u.signatureText || u.name.split(' ').pop() }, { audit: `Invited ${u.email} as ${u.role}` });
      toast.success(`Invitation sent to ${u.email}`);
    }
    onClose();
  };
  return (
    <Modal open onClose={onClose} size="lg" title={u.id ? `Edit ${value.name}` : 'Invite staff member'} description={u.id ? undefined : 'An invitation with a verification code is sent by email/SMS (simulated).'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>{u.id ? 'Save' : 'Send invitation'}</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" required><Input value={u.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Role"><Select value={u.role} disabled={u.id === currentUser(s)?.id} onChange={(e) => set('role', e.target.value as Role)} options={s.roles.map((r) => ({ value: r.id, label: r.name }))} /></Field>
          <Field label="Email" required><Input type="email" value={u.email} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Mobile"><Input value={u.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        </div>
        <Field label="Departments" hint="Leave all unticked for access to every department.">
          <div className="flex flex-wrap gap-4">{s.departments.map((d) => <Checkbox key={d.id} checked={(u.departments ?? []).includes(d.id)} onChange={(v) => set('departments', v ? [...(u.departments ?? []), d.id] : (u.departments ?? []).filter((x) => x !== d.id))} label={d.name} />)}</div>
        </Field>
        <Checkbox checked={u.mfa} onChange={(v) => set('mfa', v)} label="Require multi-factor authentication" />
        {isDoc && (
          <div className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
            <div className="text-sm font-semibold sm:col-span-2">Professional details</div>
            <Field label="Registration body"><Input value={u.regBody ?? 'BMDC'} onChange={(e) => set('regBody', e.target.value)} /></Field>
            <Field label="Registration no." required><Input value={u.regNo ?? ''} onChange={(e) => set('regNo', e.target.value)} /></Field>
            <Field label="Degrees"><Input value={u.degrees ?? ''} onChange={(e) => set('degrees', e.target.value)} /></Field>
            <Field label="Specialty"><Input list="specialty-options" value={u.specialty ?? ''} onChange={(e) => set('specialty', e.target.value)} /><datalist id="specialty-options">{masterOf(getDB(), 'specialties').map((x) => <option key={x.id} value={x.value} />)}</datalist></Field>
            <Field label="Verification status"><Select value={u.verification ?? 'pending'} onChange={(e) => set('verification', e.target.value as User['verification'])} options={['unverified', 'pending', 'verified', 'rejected']} /></Field>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function RolesPage() {
  return (
    <div>
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Administration' }, { label: 'Roles & permissions' }]} />} title="Roles & permissions" subtitle="System roles ship with the product and cannot be deleted. Custom roles can be added for your clinic." />
      <RolesMatrix />
    </div>
  );
}

function RolesMatrix() {
  const s = useDB();
  const manage = can(s, 'roles.manage') || can(s, 'team.manage');
  const [editing, setEditing] = useState<RoleDef | null>(null);
  const toggle = (role: Role, p: Permission, on: boolean) => {
    db.patch((st) => ({ roles: st.roles.map((r) => (r.id === role ? { ...r, permissions: on ? [...r.permissions, p] : r.permissions.filter((x) => x !== p) } : r)) }), { action: 'permission', entity: 'roles', summary: `${on ? 'Granted' : 'Revoked'} “${p}” ${on ? 'to' : 'from'} ${role}` });
  };
  const del = async (r: RoleDef) => {
    if (r.system) return toast.error('System roles cannot be deleted.');
    const users = s.users.filter((u) => u.role === r.id);
    if (users.length) return toast.error(`${users.length} staff member(s) still have this role. Reassign them first.`);
    if (!(await confirmDialog({ title: `Delete role “${r.name}”?`, message: 'This cannot be undone.', confirmLabel: 'Delete role', danger: true }))) return;
    db.patch((st) => ({ roles: st.roles.filter((x) => x.id !== r.id) }), { action: 'delete', entity: 'roles', summary: `Deleted custom role ${r.name}` });
    toast.success('Role deleted');
  };
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 p-4">
        <Alert tone="blue" className="flex-1" icon={<Lock />}>The owner role is locked to full access. System roles are protected from deletion. Only roles holding “Finalize / sign” can issue prescriptions.</Alert>
        {manage && <Button variant="primary" icon={<Plus />} onClick={() => setEditing({ id: '', name: '', description: '', permissions: ['dashboard.view'] })}>New role</Button>}
      </div>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line bg-slate-50/70">
              <th className="sticky left-0 bg-slate-50 px-4 py-3 text-left text-xs font-semibold text-muted uppercase">Permission</th>
              {s.roles.map((r) => (
                <th key={r.id} className="px-3 py-3 text-center text-xs font-semibold">
                  <div>{r.name.split('/')[0]}</div>
                  <div className="mt-1 flex items-center justify-center gap-1">
                    {r.system ? <Badge tone="slate"><Lock className="size-3" />System</Badge> : <Badge tone="violet">Custom</Badge>}
                    {manage && !r.system && <button aria-label={`Edit ${r.name}`} className="text-muted hover:text-ink" onClick={() => setEditing(structuredClone(r))}><Pencil className="size-3.5" /></button>}
                    {manage && !r.system && <button aria-label={`Delete ${r.name}`} className="text-muted hover:text-danger" onClick={() => del(r)}><Trash2 className="size-3.5" /></button>}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERM_GROUPS.map((g) => (
              <Fragment key={g.title}>
                <tr><td colSpan={s.roles.length + 1} className="bg-white px-4 pt-4 pb-1 text-xs font-bold tracking-wide text-brand-700 uppercase">{g.title}</td></tr>
                {g.perms.map(([p, label]) => (
                  <tr key={p} className="border-b border-line/60 hover:bg-slate-50/60">
                    <td className="sticky left-0 bg-white px-4 py-2">{label}<div className="font-mono text-2xs text-muted">{p}</div></td>
                    {s.roles.map((r) => (
                      <td key={r.id} className="text-center">
                        <input type="checkbox" aria-label={`${r.name}: ${label}`} className="size-4 accent-brand-700" disabled={r.id === 'owner' || !manage} checked={r.permissions.includes(p)} onChange={(e) => toggle(r.id, p, e.target.checked)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <RoleModal value={editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function RoleModal({ value, onClose }: { value: RoleDef; onClose: () => void }) {
  const s = useDB();
  const [r, setR] = useState(value);
  const [base, setBase] = useState('');
  const [err, setErr] = useState('');
  const save = () => {
    const name = r.name.trim();
    if (name.length < 3) return setErr('Enter a role name (at least 3 characters).');
    const id = value.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (!value.id && s.roles.some((x) => x.id === id || x.name.toLowerCase() === name.toLowerCase())) return setErr('A role with this name already exists.');
    if (value.id) db.patch((st) => ({ roles: st.roles.map((x) => (x.id === value.id ? { ...x, name, description: r.description } : x)) }), { action: 'update', entity: 'roles', summary: `Updated custom role ${name}` });
    else db.patch((st) => ({ roles: [...st.roles, { id, name, description: r.description, permissions: r.permissions }] }), { action: 'create', entity: 'roles', summary: `Created custom role ${name}` });
    toast.success('Role saved');
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={value.id ? `Edit ${value.name}` : 'New custom role'} description="Set permissions for the role in the matrix after saving." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save role</Button></>}>
      <div className="space-y-4">
        <Field label="Role name" required error={err || undefined}><Input autoFocus value={r.name} onChange={(e) => { setR({ ...r, name: e.target.value }); setErr(''); }} placeholder="e.g. Research coordinator" /></Field>
        <Field label="Description"><Textarea rows={2} value={r.description} onChange={(e) => setR({ ...r, description: e.target.value })} /></Field>
        {!value.id && (
          <Field label="Start from">
            <Select value={base} onChange={(e) => { setBase(e.target.value); const b = s.roles.find((x) => x.id === e.target.value); setR({ ...r, permissions: b ? [...b.permissions] : ['dashboard.view'] }); }} options={[{ value: '', label: 'Dashboard only' }, ...s.roles.map((x) => ({ value: x.id, label: `Copy of ${x.name}` }))]} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

function ChamberModal({ value, onClose }: { value: Chamber; onClose: () => void }) {
  const [c, setC] = useState(value);
  const save = () => {
    if (!c.name.trim() || !c.address.trim() || !c.phone.trim()) return toast.error('Name, address and phone are required');
    db.update('chambers', c.id, { ...c, active: true }, { audit: `Updated clinic settings` });
    toast.success('Clinic settings saved');
    onClose();
  };
  return (
    <Modal open onClose={onClose} size="xl" title="Clinic settings" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save clinic</Button></>}>
      <ChamberFields value={c} onChange={setC} />
    </Modal>
  );
}
