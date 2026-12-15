import { AlertTriangle, Phone } from 'lucide-react';
import { Link } from 'wouter';

import { DeptBadge } from '@/components/records';
import { Avatar, Badge, Card } from '@/components/ui';
import { ageOf } from '@/lib/utils';
import type { Patient } from '@/store/types';

/** Reusable patient information card used across clinical workspaces. */
export function PatientCard({ patient, compact }: { patient: Patient; compact?: boolean }) {
  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <Avatar name={patient.name} size={compact ? 'md' : 'lg'} />
        <div className="min-w-0 flex-1">
          <Link href={`/patients/${patient.id}`} className="font-semibold text-ink hover:text-brand-700 hover:underline">{patient.name}</Link>
          <div className="text-xs text-muted">{patient.mrn} • {ageOf(patient)} • {patient.sex === 'F' ? 'Female' : patient.sex === 'M' ? 'Male' : 'Other'}{patient.bloodGroup ? ` • ${patient.bloodGroup}` : ''}</div>
          <div className="mt-1 flex items-center gap-1 text-xs text-muted"><Phone className="size-3" />{patient.phone}</div>
          <div className="mt-2 flex flex-wrap gap-1">{(patient.departments ?? []).map((d) => <DeptBadge key={d} id={d} />)}{patient.status !== 'active' && <Badge tone="slate">{patient.status}</Badge>}</div>
        </div>
      </div>
      {patient.allergies.length > 0 ? (
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-900 ring-1 ring-red-200"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" /><span><b>Allergies:</b> {patient.allergies.join(', ')}</span></div>
      ) : (
        <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-muted">No allergies recorded</div>
      )}
      {!compact && patient.conditions.length > 0 && <div className="mt-2 text-xs"><span className="text-muted">Conditions: </span>{patient.conditions.join(', ')}</div>}
    </Card>
  );
}
