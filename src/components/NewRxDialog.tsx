import { FilePlus2, UserPlus } from 'lucide-react';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { useLocation } from 'wouter';

import { createPrescription } from '@/store/actions';
import { useDB } from '@/store/db';
import { ageOf, cn, normalizePhone } from '@/lib/utils';
import { Avatar, Button, Field, Modal, SearchInput, Select } from './ui';

let state: { open: boolean; patientId?: string; appointmentId?: string } = { open: false };
const subs = new Set<() => void>();
export function openNewRx(opts: { patientId?: string; appointmentId?: string } = {}) {
  state = { open: true, ...opts };
  subs.forEach((s) => s());
}
function close() {
  state = { open: false };
  subs.forEach((s) => s());
}

export function NewRxDialog() {
  const st = useSyncExternalStore((cb) => (subs.add(cb), () => subs.delete(cb)), () => state);
  const s = useDB();
  const [, nav] = useLocation();
  const [q, setQ] = useState('');
  const [patientId, setPatientId] = useState<string | undefined>();
  const [chamberId, setChamberId] = useState(s.session.chamberId);
  const [templateId, setTemplateId] = useState(s.settings.defaultTemplateId ?? '');
  const pid = patientId ?? st.patientId;

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = s.patients.filter((p) => p.status === 'active');
    if (!t) return list.slice(0, 8);
    return list.filter((p) => p.name.toLowerCase().includes(t) || p.mrn.toLowerCase().includes(t) || normalizePhone(p.phone).includes(normalizePhone(t) || '#')).slice(0, 8);
  }, [q, s.patients]);

  if (!st.open) return null;
  const reset = () => {
    setQ('');
    setPatientId(undefined);
    close();
  };
  const go = () => {
    if (!pid) return;
    const existingDraft = s.prescriptions.find((r) => r.patientId === pid && r.status === 'draft' && (!st.appointmentId || r.appointmentId === st.appointmentId));
    const rx = existingDraft && st.appointmentId ? existingDraft : createPrescription({ patientId: pid, chamberId, appointmentId: st.appointmentId, templateId: templateId || undefined });
    toast.success(existingDraft && st.appointmentId ? 'Opened existing draft' : `Draft ${rx.ref} created`);
    reset();
    nav(`/prescriptions/${rx.id}/edit`);
  };
  const chambers = s.chambers.filter((c) => c.active);

  return (
    <Modal
      open
      onClose={reset}
      title="New prescription"
      description="Choose the patient. Patient context loads into the editor automatically."
      footer={
        <>
          <Button onClick={reset}>Cancel</Button>
          <Button variant="primary" icon={<FilePlus2 />} disabled={!pid} onClick={go}>
            Open editor
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!st.patientId && (
          <div>
            <SearchInput autoFocus value={q} onChange={setQ} placeholder="Search by name, phone or patient ID…" />
            <div className="mt-2 max-h-64 space-y-1 overflow-y-auto scroll-thin">
              {results.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPatientId(p.id)}
                  onDoubleClick={() => {
                    setPatientId(p.id);
                    setTimeout(go, 0);
                  }}
                  className={cn('flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition', pid === p.id ? 'border-brand-500 bg-brand-50' : 'border-transparent hover:bg-slate-50')}
                >
                  <Avatar name={p.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{p.name}</div>
                    <div className="text-xs text-muted">
                      {p.mrn} • {ageOf(p)} • {p.sex} • {p.phone}
                    </div>
                  </div>
                  {p.allergies.length > 0 && <span className="rounded bg-red-50 px-1.5 text-2xs font-medium text-red-700">Allergy</span>}
                </button>
              ))}
              {!results.length && (
                <div className="py-6 text-center text-sm text-muted">
                  No patient found.{' '}
                  <button className="font-medium text-brand-700 underline" onClick={() => { reset(); nav('/patients?new=1'); }}>
                    <UserPlus className="mr-1 inline size-3.5" />
                    Register new patient
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
        {st.patientId && (
          <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
            Patient: <b>{s.patients.find((p) => p.id === st.patientId)?.name}</b>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Template / layout">
            <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)} placeholder="Blank" options={s.templates.filter((t) => !t.archived).map((t) => ({ value: t.id, label: t.name }))} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
