import type { Patient, Prescription } from '@workspace/api-client-react';
import './PrescriptionSheet.css';

type DoctorDetails = {
  name: string;
  degrees?: string | null;
  designation?: string | null;
  institute?: string | null;
  registrationNumber?: string | null;
  chamberName?: string | null;
  chamberAddress?: string | null;
  chamberPhone?: string | null;
  visitingHours?: string | null;
};

type Examination = {
  bp?: string | number | null;
  bloodPressure?: string | number | null;
  pulse?: string | number | null;
  temp?: string | number | null;
  temperature?: string | number | null;
  spo2?: string | number | null;
  oxygenSaturation?: string | number | null;
  weight?: string | number | null;
  notes?: string | null;
  findings?: string | null;
};

type Advice = {
  diet?: string | null;
  lifestyle?: string | null;
  general?: string | null;
  followup?: string | null;
  other?: string | null;
};

function text(value: unknown): string {
  return value == null ? '' : String(value).trim();
}

function lines(value: string | string[] | null | undefined): string[] {
  if (Array.isArray(value)) return value.flatMap(line => lines(line));
  return text(value).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date);
}

function getAge(dateOfBirth: string | undefined, onDate: string): string {
  if (!dateOfBirth) return '';
  const birth = new Date(dateOfBirth);
  const when = new Date(onDate);
  if (Number.isNaN(birth.getTime()) || Number.isNaN(when.getTime()) || birth > when) return '';
  let age = when.getUTCFullYear() - birth.getUTCFullYear();
  if (
    when.getUTCMonth() < birth.getUTCMonth() ||
    (when.getUTCMonth() === birth.getUTCMonth() && when.getUTCDate() < birth.getUTCDate())
  ) age--;
  return `${age} years`;
}

function ClinicalSection({ title, entries }: { title: string; entries: string[] }) {
  if (!entries.length) return null;
  return (
    <section className="rc-prescription-sheet__clinical-section">
      <h3>{title}</h3>
      <ul>{entries.map((entry, index) => <li key={`${index}-${entry}`}>{entry}</li>)}</ul>
    </section>
  );
}

export default function PrescriptionSheet({
  prescription,
  patient,
  doctor,
  preview = false,
}: {
  prescription: Prescription;
  patient?: Patient;
  doctor?: DoctorDetails;
  preview?: boolean;
}) {
  const details = prescription.clinicalDetails;
  const profile = prescription.doctorProfile ?? doctor;
  const date = prescription.status === 'issued'
    ? prescription.issuedAt || prescription.createdAt
    : prescription.createdAt;
  const snapshotName = text(prescription.patientName);
  const patientName = snapshotName || (patient ? [patient.firstName, patient.lastName].filter(Boolean).join(' ') : '');
  const prescriberName = text(prescription.prescriberName) || text(doctor?.name);
  const vitals: Examination = details?.examination ?? {};
  const vitalEntries = [
    ['Blood pressure', vitals.bp, 'mmHg'],
    ['Pulse', vitals.pulse, 'bpm'],
    ['Temperature', vitals.temperature, '°F'],
    ['SpO₂', vitals.spo2, '%'],
  ].filter(([, value]) => text(value));
  const examNotes = lines(details?.examination?.findings);
  const advice: Advice | null = details?.advice ?? null;
  const adviceEntries: Array<[string, string]> = advice
    ? ([
        ['Diet', text(advice.diet)],
        ['Lifestyle', text(advice.lifestyle)],
        ['General', text(advice.general)],
        ['Follow-up', text(advice.followup)],
        ['Other', text(advice.other)],
      ] as Array<[string, string]>)
      .filter(([, value]) => Boolean(value))
    : [];
  if (text(prescription.patientInstructions)) adviceEntries.push(['Instructions', text(prescription.patientInstructions)]);
  if (text(prescription.warnings)) adviceEntries.push(['Precautions', text(prescription.warnings)]);
  const nextVisit = formatDate(prescription.followUpDate);
  const status = preview ? 'Unsaved preview' : prescription.status === 'issued' ? 'Issued' : prescription.status === 'cancelled' ? 'Cancelled' : 'Draft';
  const age = getAge(patient?.dateOfBirth, date);
  const gender = text(patient?.gender);

  return (
    <div className="rc-prescription-sheet" data-testid="prescription-sheet">
      <div className="rc-prescription-sheet__toolbar">
        <div>
          <span className="rc-prescription-sheet__eyebrow">Document preview</span>
          <p>{preview ? 'New prescription' : `Prescription #${prescription.id}`} · {status.toLowerCase()}</p>
        </div>
        {!preview && <button type="button" onClick={() => window.print()} data-testid="button-print-prescription">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
            <path d="M6 14h12v7H6zM18 12h.01" />
          </svg>
          Print prescription
        </button>}
      </div>

      <article className="rc-prescription-sheet__paper" aria-label={preview ? 'Unsaved prescription preview' : `Prescription ${prescription.id}`}>
        <div className="rc-prescription-sheet__top-rule" aria-hidden="true" />
        <header className="rc-prescription-sheet__header">
          <div className="rc-prescription-sheet__doctor">
            <span className="rc-prescription-sheet__eyebrow">Prescribing clinician</span>
            <h1>{prescriberName || 'Prescribing clinician'}</h1>
            {profile?.degrees && <p className="rc-prescription-sheet__degrees">{profile.degrees}</p>}
            {profile?.designation && <p>{profile.designation}</p>}
            {profile?.institute && <p>{profile.institute}</p>}
            {profile?.registrationNumber && <p className="rc-prescription-sheet__registration">Registration no. {profile.registrationNumber}</p>}
          </div>
          <div className="rc-prescription-sheet__identity">
            <div className="rc-prescription-sheet__brand">R<span>+</span></div>
            <strong>RheumaCare</strong>
            <span>Clinical prescription</span>
          </div>
          <div className="rc-prescription-sheet__chamber">
            {profile?.chamberName && <strong>{profile.chamberName}</strong>}
            {profile?.chamberAddress && <p>{profile.chamberAddress}</p>}
            {profile?.chamberPhone && <p>{profile.chamberPhone}</p>}
            {profile?.visitingHours && <p>Visiting hours: {profile.visitingHours}</p>}
            {!profile?.chamberName && !profile?.chamberAddress && !profile?.chamberPhone && !profile?.visitingHours && (
              <span className="rc-prescription-sheet__department">{prescription.department}</span>
            )}
          </div>
        </header>

        <div className="rc-prescription-sheet__patient-bar">
          <div className="rc-prescription-sheet__patient-name">
            <span>Patient</span>
            <strong data-testid="text-prescription-patient">{patientName || 'Not recorded'}</strong>
          </div>
          {age && <div><span>Age</span><strong>{age}</strong></div>}
          {gender && <div><span>Sex</span><strong>{gender}</strong></div>}
          <div><span>Date</span><strong data-testid="text-prescription-date">{formatDate(date)}</strong></div>
          <div><span>Prescription</span><strong className="rc-prescription-sheet__mono">{preview ? 'Pending save' : `#${prescription.id}`}</strong></div>
        </div>

        <div className="rc-prescription-sheet__body">
          <aside className="rc-prescription-sheet__clinical" aria-label="Clinical notes">
            <ClinicalSection title="Chief complaints" entries={lines(details?.chiefComplaints)} />
            {(vitalEntries.length > 0 || examNotes.length > 0) && (
              <section className="rc-prescription-sheet__clinical-section">
                <h3>Examination &amp; vitals</h3>
                {vitalEntries.length > 0 && (
                  <dl className="rc-prescription-sheet__vitals">
                    {vitalEntries.map(([label, value, unit]) => (
                      <div key={String(label)}>
                        <dt>{label}</dt>
                        <dd>{value}{unit ? ` ${unit}` : ''}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {examNotes.length > 0 && <ul>{examNotes.map((note, index) => <li key={`${index}-${note}`}>{note}</li>)}</ul>}
              </section>
            )}
            <ClinicalSection title="Investigations" entries={lines(details?.investigations)} />
            {prescription.diagnosisSummary && (
              <section className="rc-prescription-sheet__clinical-section rc-prescription-sheet__diagnosis">
                <h3>Diagnosis</h3>
                <p data-testid="text-prescription-diagnosis">{prescription.diagnosisSummary}</p>
              </section>
            )}
          </aside>

          <main className="rc-prescription-sheet__treatment">
            <div className="rc-prescription-sheet__rx-heading">
              <span aria-hidden="true">Rx</span>
              <div><h2>Medication plan</h2><p>{prescription.items.length} {prescription.items.length === 1 ? 'medicine' : 'medicines'} prescribed</p></div>
            </div>
            {prescription.items.length > 0 ? (
              <ol className="rc-prescription-sheet__medicines">
                {prescription.items.map((item, index) => (
                  <li key={item.id ?? index} data-testid={`row-prescription-medicine-${item.id ?? index}`}>
                    <span className="rc-prescription-sheet__med-number">{String(index + 1).padStart(2, '0')}</span>
                    <div className="rc-prescription-sheet__med-detail">
                      <div className="rc-prescription-sheet__med-title">
                        {item.dosageForm && <span className="rc-prescription-sheet__form">{item.dosageForm}</span>}
                        <strong>{item.brandName}</strong>
                        {item.strength && <span>{item.strength}</span>}
                      </div>
                      {item.genericName && <p className="rc-prescription-sheet__generic">{item.genericName}</p>}
                      <div className="rc-prescription-sheet__regimen">
                        <span><b>Dose</b> {item.dose}</span>
                        <span><b>Frequency</b> {item.frequency}</span>
                        <span><b>Duration</b> {item.duration}</span>
                      </div>
                      <p className="rc-prescription-sheet__med-meta">
                        {[
                          item.route && `Route: ${item.route}`,
                          item.timing && `Timing: ${item.timing}`,
                          item.quantity && `Dispense: ${item.quantity}`,
                        ].filter(Boolean).join('  ·  ')}
                      </p>
                      {item.instructions && <p className="rc-prescription-sheet__med-instruction">{item.instructions}</p>}
                      {item.indication && <p className="rc-prescription-sheet__med-indication">For: {item.indication}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            ) : <p className="rc-prescription-sheet__no-meds">No medicines recorded on this prescription.</p>}

            {adviceEntries.length > 0 && (
              <section className="rc-prescription-sheet__advice">
                <h2>Care instructions</h2>
                <dl>{adviceEntries.map(([label, value], index) => (
                  <div key={`${label}-${index}`}><dt>{label}</dt><dd>{value}</dd></div>
                ))}</dl>
              </section>
            )}

            {nextVisit && (
              <div className="rc-prescription-sheet__next">
                <span>Next visit</span>
                <strong>{nextVisit}</strong>
              </div>
            )}
          </main>
        </div>

        <footer className="rc-prescription-sheet__footer">
          <div>
            <span className={`rc-prescription-sheet__status rc-prescription-sheet__status--${prescription.status}`} data-testid="status-prescription">{status}</span>
            <p>{preview ? 'Not saved' : `Prescription #${prescription.id}`} · {formatDate(date)}</p>
            {(preview || prescription.status === 'draft') && <p>Draft copy — review before use.</p>}
            {prescription.status === 'cancelled' && <p>Cancelled prescription — not for dispensing.</p>}
          </div>
          <div className="rc-prescription-sheet__footer-clinician">
            <span className="rc-prescription-sheet__sign-line" aria-hidden="true" />
            <strong>{prescriberName || 'Prescribing clinician'}</strong>
            <span>Prescribing clinician</span>
          </div>
        </footer>
        <div className="rc-prescription-sheet__bottom-rule"><span>RheumaCare</span><span>Clinical record · Printed copy</span></div>
      </article>
    </div>
  );
}