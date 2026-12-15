import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { useListPatients } from '@workspace/api-client-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
  Printer, Users, ChevronRight, User, Activity,
  FlaskConical, Stethoscope, ClipboardList, Pill, Calendar,
  HeartPulse, AlertTriangle, CheckCircle2, XCircle, FileText,
  Syringe, Salad, Dumbbell, Send, Microscope, TestTube,
  Phone, MapPin, ShieldAlert, Clock, TrendingUp,
} from 'lucide-react';
import { format, differenceInYears, parseISO, isValid } from 'date-fns';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function safeFormat(v: string | null | undefined, fmt: string, fb = '—') {
  if (!v) return fb;
  const d = new Date(v);
  return isValid(d) ? format(d, fmt) : fb;
}

function calcAge(dob: string): number {
  try { return differenceInYears(new Date(), parseISO(dob)); } catch { return 0; }
}

function parseScores(notes: string): Record<string, string> {
  const match = notes?.match(/^\[Scores: ([^\]]+)\]/);
  if (!match) return {};
  const out: Record<string, string> = {};
  match[1].split(' | ').forEach(s => {
    const i = s.lastIndexOf(':');
    if (i === -1) return;
    out[s.slice(0, i).trim()] = s.slice(i + 1).trim().split(' ')[0];
  });
  return out;
}

function severityColor(s: string) {
  if (s === 'severe') return 'bg-red-100 text-red-800 border-red-300';
  if (s === 'moderate') return 'bg-amber-100 text-amber-800 border-amber-300';
  return 'bg-green-100 text-green-800 border-green-300';
}

function statusDot(s: string) {
  if (/completed|administered|active|reviewed/.test(s)) return 'bg-green-500';
  if (/in-progress|pending|accepted/.test(s)) return 'bg-amber-400';
  if (/action-required|urgent/.test(s)) return 'bg-red-500';
  return 'bg-slate-400';
}

function urgencyBadge(u: string) {
  if (u === 'urgent') return 'bg-red-100 text-red-800 border-red-200';
  if (u === 'soon') return 'bg-amber-100 text-amber-800 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

function YN({ v }: { v: boolean | null | undefined }) {
  return v
    ? <span className="inline-flex items-center gap-1 text-green-700 font-semibold text-[11px]"><CheckCircle2 className="h-3 w-3" />Yes</span>
    : <span className="inline-flex items-center gap-1 text-slate-400 text-[11px]"><XCircle className="h-3 w-3" />No</span>;
}

function SRow({ label, value }: { label: string; value?: string | number | null | React.ReactNode }) {
  return (
    <div className="flex justify-between items-start py-1.5 border-b border-slate-100 last:border-0">
      <span className="text-[11px] text-slate-500 shrink-0 w-44">{label}</span>
      <span className="text-[11px] font-medium text-right text-slate-800 max-w-[55%] break-words">{value ?? '—'}</span>
    </div>
  );
}

function Section({ icon: Icon, title, children, accent = 'blue', letter }: {
  icon: React.ElementType; title: string; children: React.ReactNode; accent?: string; letter: string;
}) {
  const colors: Record<string, string> = {
    blue: 'bg-blue-700', green: 'bg-green-700', amber: 'bg-amber-600',
    red: 'bg-red-700', purple: 'bg-purple-700', teal: 'bg-teal-700',
    indigo: 'bg-indigo-700', rose: 'bg-rose-700', cyan: 'bg-cyan-700',
    orange: 'bg-orange-600', lime: 'bg-lime-700', pink: 'bg-pink-700',
    sky: 'bg-sky-700', violet: 'bg-violet-700',
  };
  return (
    <div className="mb-5 break-inside-avoid">
      <div className={`flex items-center gap-2 px-3 py-2 rounded-t-md text-white text-[11px] font-bold uppercase tracking-wider ${colors[accent] ?? colors.blue}`}>
        <span className="bg-white/20 rounded px-1.5 py-0.5 font-mono text-[10px]">{letter}</span>
        <Icon className="h-3.5 w-3.5" />
        {title}
      </div>
      <div className="border border-t-0 rounded-b-md px-4 py-3 bg-white">
        {children}
      </div>
    </div>
  );
}

function EmptyState({ msg }: { msg: string }) {
  return <p className="text-[11px] text-slate-400 italic py-1">{msg}</p>;
}

// ─── Extract key labs ─────────────────────────────────────────────────────────

function extractKeyLabs(testResults: any[]) {
  const patterns = [
    { key: 'CRP', label: 'CRP', regex: /CRP[:\s]+([\d.]+\s*mg\/L[^,)]*)/i },
    { key: 'ESR', label: 'ESR', regex: /ESR[:\s]+([\d.]+\s*mm\/hr[^,)]*)/i },
    { key: 'RF', label: 'Rheumatoid Factor', regex: /RF[:\s]+([^,.\n]*(positive|negative|\d+)[^,.\n]*)/i },
    { key: 'Anti-CCP', label: 'Anti-CCP', regex: /Anti-CCP[:\s]+([^,.\n]+)/i },
    { key: 'ANA', label: 'ANA', regex: /ANA[:\s]+([^,.\n]+)/i },
    { key: 'anti-dsDNA', label: 'Anti-dsDNA', regex: /anti-dsDNA[:\s]+([^,.\n]+)/i },
    { key: 'HLA-B27', label: 'HLA-B27', regex: /HLA[- ]B27[:\s]+([^,.\n]+)/i },
    { key: 'Uric Acid', label: 'Uric Acid', regex: /uric acid[:\s]+([^,.\n]+)/i },
    { key: 'C3', label: 'Complement C3', regex: /C3[:\s]+([\d.]+\s*g\/L[^,)]*)/i },
    { key: 'C4', label: 'Complement C4', regex: /C4[:\s]+([\d.]+\s*g\/L[^,)]*)/i },
    { key: 'Hb', label: 'Haemoglobin', regex: /Hb[:\s]+([\d.]+\s*g\/dL[^,)]*)/i },
    { key: 'WBC', label: 'WBC', regex: /WBC[:\s]+([\d.]+[^,)]*)/i },
    { key: 'Plt', label: 'Platelets', regex: /Plt[:\s]+([\d.]+[^,)]*)/i },
    { key: 'ALT', label: 'ALT', regex: /ALT[:\s]+([\d.]+\s*U\/L[^,)]*)/i },
    { key: 'Creatinine', label: 'Creatinine', regex: /Creatinine[:\s]+([\d.]+\s*umol\/L[^,)]*)/i },
    { key: 'eGFR', label: 'eGFR', regex: /eGFR[:\s]+([\d.]+[^,)]*)/i },
    { key: 'Proteinuria', label: 'Proteinuria (24hr)', regex: /24hr urine protein[:\s]+([^,.\n]+)/i },
  ];

  const seen = new Set<string>();
  const results: { label: string; value: string; abnormal: boolean }[] = [];

  testResults.forEach(r => {
    const text = (r.resultSummary ?? '') + ' ' + (r.detailedFindings ?? '');
    patterns.forEach(({ key, label, regex }) => {
      if (seen.has(key)) return;
      const m = text.match(regex);
      if (m) {
        seen.add(key);
        const val = m[1].trim().replace(/\s+/g, ' ').substring(0, 70);
        const abnormal = /elevated|high|positive|low|significant|reduced|impaired|nephrotic|very high|markedly/i.test(val + ' ' + text);
        results.push({ label, value: val, abnormal });
      }
    });
  });

  return results;
}

// ─── Full patient document ────────────────────────────────────────────────────

function PatientDocument({
  patient, diagnoses, consultations, testResults, testOrders,
  intakeForms, referrals, exerciseManuals, dietCharts, injectionRecords,
  appointments, serial,
}: {
  patient: any; diagnoses: any[]; consultations: any[]; testResults: any[];
  testOrders: any[]; intakeForms: any[]; referrals: any[]; exerciseManuals: any[];
  dietCharts: any[]; injectionRecords: any[]; appointments: any[]; serial: number;
}) {
  const age = patient.dateOfBirth ? calcAge(patient.dateOfBirth) : null;

  const sortedConsultations = [...consultations].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const sortedIntakes = [...intakeForms].sort((a, b) => b.id - a.id);
  const latestIntake = sortedIntakes[0];
  const latestConsultation = sortedConsultations[0];

  const latestScores = latestConsultation ? parseScores(latestConsultation.doctorNotes ?? '') : {};
  const allScoreEntries = consultations.flatMap(c => {
    const sc = parseScores(c.doctorNotes ?? '');
    return Object.entries(sc).map(([k, v]) => ({ key: k, val: v, date: c.createdAt }));
  });

  const bmi = latestIntake?.height && latestIntake?.weight
    ? (latestIntake.weight / Math.pow(latestIntake.height / 100, 2)).toFixed(1) : null;

  const keyLabs = extractKeyLabs(testResults);
  const primaryDx = diagnoses[0];
  const docDate = safeFormat(new Date().toISOString(), 'dd MMM yyyy');

  const physioReferrals = referrals.filter(r => r.type === 'physiotherapy');
  const nutritionReferrals = referrals.filter(r => r.type === 'nutrition');
  const otherReferrals = referrals.filter(r => r.type !== 'physiotherapy' && r.type !== 'nutrition');

  return (
    <div className="bg-white border-2 border-slate-300 rounded-xl overflow-hidden shadow-sm print-page mb-10">
      {/* ── Document header ── */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-700 text-white px-6 py-5 flex justify-between items-start">
        <div>
          <div className="text-[9px] font-semibold uppercase tracking-widest text-slate-400 mb-1">
            RheumaCare — DNA Health Communications · Comprehensive Patient Disease Study
          </div>
          <h2 className="text-2xl font-bold tracking-tight">{patient.firstName} {patient.lastName}</h2>
          <div className="flex flex-wrap items-center gap-3 mt-2 text-slate-300 text-[11px]">
            {age && <span className="flex items-center gap-1"><User className="h-3 w-3" />{age} yrs</span>}
            <span className="capitalize">{patient.gender}</span>
            {patient.bloodGroup && <span>Blood: {patient.bloodGroup}</span>}
            {patient.phone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{patient.phone}</span>}
            {patient.email && <span>{patient.email}</span>}
          </div>
          {patient.address && (
            <div className="flex items-start gap-1 mt-1 text-slate-400 text-[11px]">
              <MapPin className="h-3 w-3 mt-0.5 shrink-0" />{patient.address}
            </div>
          )}
        </div>
        <div className="text-right shrink-0 ml-4">
          <div className="font-mono text-xl font-bold text-white">#{String(patient.id).padStart(5, '0')}</div>
          <div className="text-[9px] text-slate-400 mt-0.5">SL. {String(serial).padStart(3, '0')}</div>
          <div className="text-[9px] text-slate-400">Document Date: {docDate}</div>
          <div className="text-[9px] text-slate-400 mt-1">
            {consultations.length} consults · {testResults.length} results · {injectionRecords.length} injections
          </div>
          {primaryDx && (
            <Badge className={`mt-2 text-[10px] font-semibold ${severityColor(primaryDx.severity)}`}>
              {primaryDx.severity?.toUpperCase()}
            </Badge>
          )}
        </div>
      </div>

      <div className="p-5">

        {/* ── A: Demographics ── */}
        <Section icon={User} title="Patient Demographics" accent="blue" letter="A">
          <div className="grid grid-cols-2 gap-x-10">
            <div>
              <SRow label="Full Name" value={`${patient.firstName} ${patient.lastName}`} />
              <SRow label="Date of Birth" value={safeFormat(patient.dateOfBirth, 'dd MMM yyyy')} />
              <SRow label="Age" value={age ? `${age} years` : null} />
              <SRow label="Gender" value={<span className="capitalize">{patient.gender}</span>} />
              <SRow label="Blood Group" value={patient.bloodGroup} />
              <SRow label="Known Allergies" value={
                patient.allergies
                  ? <span className="text-red-700 font-semibold">{patient.allergies}</span>
                  : 'NKDA'
              } />
            </div>
            <div>
              <SRow label="Phone" value={patient.phone} />
              <SRow label="Email" value={patient.email} />
              <SRow label="Address" value={patient.address} />
              <SRow label="Emergency Contact" value={patient.emergencyContact} />
              <SRow label="Emergency Phone" value={patient.emergencyPhone} />
              <SRow label="Referred By" value={patient.referredBy} />
            </div>
          </div>
          {patient.notes && (
            <div className="mt-3 pt-2 border-t border-slate-100 bg-amber-50/60 rounded px-3 py-2">
              <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wide">Clinical Note: </span>
              <span className="text-[11px] text-slate-700">{patient.notes}</span>
            </div>
          )}
        </Section>

        {/* ── B: Diagnoses ── */}
        <Section icon={Activity} title="Diagnoses & Disease Classification" accent="red" letter="B">
          {diagnoses.length === 0
            ? <EmptyState msg="No diagnoses recorded." />
            : (
              <div className="space-y-3">
                {diagnoses.map((d: any) => (
                  <div key={d.id} className="border border-slate-200 rounded-lg p-3 bg-slate-50/40">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-mono text-[10px] bg-slate-200 px-1.5 py-0.5 rounded text-slate-700 font-bold">{d.icdCode}</span>
                      <span className="text-[13px] font-bold text-slate-800">{d.condition}</span>
                      <Badge variant="outline" className={`text-[10px] ${severityColor(d.severity)}`}>{d.severity}</Badge>
                      <Badge variant="outline" className="text-[10px]">{d.status}</Badge>
                    </div>
                    <div className="text-[11px] text-slate-500 flex gap-4">
                      <span>Onset: <strong>{d.onsetDate ?? '—'}</strong></span>
                      <span>Diagnosed: <strong>{safeFormat(d.dateOfDiagnosis, 'dd MMM yyyy')}</strong></span>
                    </div>
                    {d.notes && <p className="text-[11px] text-slate-600 mt-1 border-l-2 border-slate-300 pl-2">{d.notes}</p>}
                  </div>
                ))}
              </div>
            )}
        </Section>

        {/* ── C: Appointments ── */}
        <Section icon={Calendar} title="Appointment Timeline" accent="sky" letter="C">
          {appointments.length === 0
            ? <EmptyState msg="No appointments recorded." />
            : (
              <div className="space-y-1">
                {[...appointments].sort((a, b) => new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime()).map((a: any) => (
                  <div key={a.id} className="flex items-start gap-3 py-1.5 border-b border-slate-100 last:border-0">
                    <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${statusDot(a.status)}`} />
                    <div className="flex-1">
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="text-[11px] font-bold text-slate-700">{safeFormat(a.scheduledDate, 'dd MMM yyyy')} {a.scheduledTime && <span className="font-normal text-slate-500">at {a.scheduledTime}</span>}</span>
                        <Badge variant="outline" className="text-[10px] capitalize">{a.type?.replace(/_/g, ' ')}</Badge>
                        <Badge variant="outline" className={`text-[10px] ${statusDot(a.status) === 'bg-green-500' ? 'border-green-200 text-green-700 bg-green-50' : 'border-amber-200 text-amber-700 bg-amber-50'}`}>{a.status}</Badge>
                      </div>
                      {a.notes && <p className="text-[11px] text-slate-500 mt-0.5">{a.notes}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
        </Section>

        {/* ── D: Intake Assessment History ── */}
        <Section icon={ClipboardList} title="Intake Assessment History (All Visits)" accent="teal" letter="D">
          {sortedIntakes.length === 0
            ? <EmptyState msg="No intake forms on file." />
            : (
              <div className="space-y-4">
                {sortedIntakes.map((intake: any, idx: number) => {
                  const ibmi = intake.height && intake.weight
                    ? (intake.weight / Math.pow(intake.height / 100, 2)).toFixed(1) : null;
                  return (
                    <div key={intake.id} className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="bg-teal-50 border-b border-teal-100 px-3 py-2 flex justify-between items-center">
                        <span className="text-[11px] font-bold text-teal-800">
                          Visit {sortedIntakes.length - idx} — {safeFormat(intake.createdAt, 'dd MMM yyyy')}
                          {idx === 0 && <span className="ml-2 bg-teal-600 text-white text-[9px] px-1.5 py-0.5 rounded">Latest</span>}
                        </span>
                        <span className="text-[11px] text-teal-700 font-medium">Pain: {intake.painScale ?? '—'}/10</span>
                      </div>
                      <div className="p-3">
                        <div className="grid grid-cols-2 gap-x-8 mb-2">
                          <div>
                            <SRow label="Chief Complaint" value={intake.chiefComplaint} />
                            <SRow label="Symptoms Started" value={intake.symptomsStarted} />
                            <SRow label="Affected Joints" value={intake.affectedJoints} />
                            <SRow label="Current Medications" value={intake.currentMedications} />
                            <SRow label="Previous Surgeries" value={intake.previousSurgeries} />
                            <SRow label="Family History" value={intake.familyHistory} />
                            <SRow label="Previous Rheumatic Disease" value={<YN v={intake.previousRheumaticDisease} />} />
                          </div>
                          <div>
                            <SRow label="Blood Pressure" value={intake.bloodPressure} />
                            <SRow label="Heart Rate" value={intake.heartRate ? `${intake.heartRate} bpm` : null} />
                            <SRow label="Temperature" value={intake.temperature ? `${intake.temperature} °C` : null} />
                            <SRow label="O₂ Saturation" value={intake.oxygenSaturation ? `${intake.oxygenSaturation}%` : null} />
                            <SRow label="Weight / Height" value={intake.weight && intake.height ? `${intake.weight} kg / ${intake.height} cm` : null} />
                            <SRow label="BMI" value={ibmi ? `${ibmi} kg/m²` : null} />
                          </div>
                        </div>
                        <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-100">
                          {[
                            { label: 'Morning Stiffness', v: intake.morningStiffness, extra: intake.morningStiffnessDuration ? `${intake.morningStiffnessDuration} min` : null },
                            { label: 'Joint Swelling', v: intake.swelling },
                            { label: 'Fatigue', v: intake.fatigue },
                            { label: 'Fever', v: intake.fever },
                            { label: 'Weight Loss', v: intake.weightLoss },
                            { label: 'Skin Rash', v: intake.skinRash },
                            { label: 'Eye Problems', v: intake.eyeProblems },
                            { label: 'Smoking', v: intake.smokingHistory },
                            { label: 'Alcohol', v: intake.alcoholHistory },
                          ].map(item => (
                            <div key={item.label} className="text-center bg-slate-50 rounded p-1.5">
                              <div className="text-[9px] text-slate-500 mb-0.5">{item.label}</div>
                              <YN v={item.v} />
                              {item.extra && <div className="text-[9px] text-slate-600 mt-0.5">{item.extra}</div>}
                            </div>
                          ))}
                        </div>
                        {intake.notes && (
                          <div className="mt-2 text-[11px] text-slate-600 bg-slate-50 rounded px-2 py-1 border-l-2 border-slate-300">
                            {intake.notes}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
        </Section>

        {/* ── E: Consultations ── */}
        <Section icon={Stethoscope} title="Clinical Consultation Records" accent="green" letter="E">
          {sortedConsultations.length === 0
            ? <EmptyState msg="No consultations recorded." />
            : (
              <div className="space-y-3">
                {sortedConsultations.map((c: any, idx: number) => {
                  const scores = parseScores(c.doctorNotes ?? '');
                  const cleanNotes = (c.doctorNotes ?? '').replace(/^\[Scores:[^\]]+\]\s*/, '');
                  return (
                    <div key={c.id} className="border border-slate-200 rounded-lg overflow-hidden">
                      <div className="bg-green-50 border-b border-green-100 px-3 py-2 flex justify-between items-center flex-wrap gap-2">
                        <span className="text-[11px] font-bold text-green-800">
                          Consultation {sortedConsultations.length - idx} — {safeFormat(c.createdAt, 'dd MMM yyyy')}
                          {idx === 0 && <span className="ml-2 bg-green-600 text-white text-[9px] px-1.5 py-0.5 rounded">Latest</span>}
                        </span>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-[10px]">{c.status}</Badge>
                          {c.followUpDate && <span className="text-[10px] text-green-700">Follow-up: {safeFormat(c.followUpDate, 'dd MMM yyyy')}</span>}
                        </div>
                      </div>
                      <div className="p-3 space-y-2">
                        {c.affectedBodyParts?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {(c.affectedBodyParts as string[]).map(p => (
                              <span key={p} className="text-[10px] bg-blue-50 border border-blue-200 text-blue-700 px-2 py-0.5 rounded-full capitalize">{p}</span>
                            ))}
                          </div>
                        )}
                        {c.clinicalFindings && (
                          <div className="text-[11px]">
                            <span className="font-bold text-slate-600">Clinical Findings: </span>
                            <span className="text-slate-700">{c.clinicalFindings}</span>
                          </div>
                        )}
                        {c.provisionalDiagnosis && (
                          <div className="text-[11px]">
                            <span className="font-bold text-slate-600">Provisional Diagnosis: </span>
                            <span className="text-slate-700 font-medium">{c.provisionalDiagnosis}</span>
                          </div>
                        )}
                        {cleanNotes && (
                          <div className="text-[11px]">
                            <span className="font-bold text-slate-600">Doctor Notes: </span>
                            <span className="text-slate-700">{cleanNotes}</span>
                          </div>
                        )}
                        {c.treatmentPlan && (
                          <div className="text-[11px] bg-blue-50 border border-blue-100 rounded p-2">
                            <span className="font-bold text-blue-700">Treatment Plan: </span>
                            <span className="text-slate-700 whitespace-pre-line">{c.treatmentPlan}</span>
                          </div>
                        )}
                        {Object.keys(scores).length > 0 && (
                          <div className="flex gap-2 flex-wrap pt-1">
                            {Object.entries(scores).map(([k, v]) => (
                              <span key={k} className="text-[10px] bg-amber-50 border border-amber-200 text-amber-800 px-2 py-0.5 rounded-full font-mono">{k}: <strong>{v}</strong></span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
        </Section>

        {/* ── F: Investigations Ordered ── */}
        <Section icon={TestTube} title="Investigations Ordered" accent="indigo" letter="F">
          {testOrders.length === 0
            ? <EmptyState msg="No test orders on file." />
            : (
              <div className="space-y-1">
                {[...testOrders].sort((a, b) => new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime()).map((o: any) => (
                  <div key={o.id} className="flex items-start gap-3 py-1.5 border-b border-slate-100 last:border-0">
                    <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${statusDot(o.status)}`} />
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-bold text-slate-800">{o.testName}</span>
                        <Badge variant="outline" className={`text-[10px] ${urgencyBadge(o.urgency)}`}>{o.urgency}</Badge>
                        <span className="text-[10px] bg-slate-100 text-slate-600 border border-slate-200 px-1.5 py-0.5 rounded capitalize">{o.testType}</span>
                        <Badge variant="outline" className="text-[10px]">{o.status}</Badge>
                      </div>
                      <div className="flex gap-4 mt-0.5">
                        {o.scheduledDate && <span className="text-[10px] text-slate-500">Scheduled: {safeFormat(o.scheduledDate, 'dd MMM yyyy')}</span>}
                        {o.instructions && <span className="text-[10px] text-slate-500 italic">{o.instructions}</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </Section>

        {/* ── G: Key Biomarkers ── */}
        {keyLabs.length > 0 && (
          <Section icon={TrendingUp} title="Key Biomarker Summary" accent="purple" letter="G">
            <div className="grid grid-cols-2 gap-x-8">
              {keyLabs.map(lab => (
                <SRow
                  key={lab.label}
                  label={lab.label}
                  value={
                    <span className={lab.abnormal ? 'text-red-700 font-bold' : 'text-green-700 font-medium'}>
                      {lab.abnormal && <AlertTriangle className="inline h-3 w-3 mr-1" />}
                      {lab.value}
                    </span>
                  }
                />
              ))}
            </div>
          </Section>
        )}

        {/* ── H: Lab & Imaging Results ── */}
        <Section icon={Microscope} title="Laboratory & Imaging Results" accent="violet" letter="H">
          {testResults.length === 0
            ? <EmptyState msg="No laboratory or imaging results on file." />
            : (
              <div className="space-y-3">
                {[...testResults].sort((a, b) => new Date(b.resultDate).getTime() - new Date(a.resultDate).getTime()).map((r: any) => (
                  <div key={r.id} className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className={`px-3 py-2 border-b flex justify-between items-center ${r.status === 'action-required' ? 'bg-red-50 border-red-100' : 'bg-slate-50 border-slate-100'}`}>
                      <span className="text-[11px] font-bold text-slate-700">{safeFormat(r.resultDate, 'dd MMM yyyy')}</span>
                      <Badge variant="outline" className={`text-[10px] ${r.status === 'action-required' ? 'border-red-300 text-red-700 bg-red-50' : r.status === 'reviewed' ? 'border-green-300 text-green-700 bg-green-50' : ''}`}>
                        {r.status === 'action-required' && <AlertTriangle className="h-2.5 w-2.5 mr-1" />}
                        {r.status}
                      </Badge>
                    </div>
                    <div className="p-3 space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-800">{r.resultSummary}</p>
                      {r.detailedFindings && <p className="text-[11px] text-slate-600">{r.detailedFindings}</p>}
                      {r.doctorOpinion && (
                        <div className="text-[11px] text-blue-800 bg-blue-50 border border-blue-100 rounded p-2 mt-1">
                          <span className="font-bold">Doctor Opinion: </span>{r.doctorOpinion}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
        </Section>

        {/* ── I: Disease Activity Scores ── */}
        {allScoreEntries.length > 0 && (
          <Section icon={Activity} title="Disease Activity Scores" accent="amber" letter="I">
            <div className="grid grid-cols-3 gap-3 mb-3">
              {Object.entries(latestScores).map(([name, val]) => {
                const num = parseFloat(val);
                let interp = '';
                let color = 'text-slate-700';
                if (name === 'DAS28-CRP') {
                  interp = num >= 5.1 ? 'High Activity' : num >= 3.2 ? 'Moderate Activity' : num >= 2.6 ? 'Low Activity' : 'Remission';
                  color = num >= 5.1 ? 'text-red-700' : num >= 3.2 ? 'text-amber-700' : 'text-green-700';
                }
                if (name === 'BASDAI') {
                  interp = num >= 4 ? 'Active Disease' : num >= 2 ? 'Moderate' : 'Inactive';
                  color = num >= 4 ? 'text-red-700' : num >= 2 ? 'text-amber-700' : 'text-green-700';
                }
                if (name === 'ASDAS-CRP') {
                  interp = num >= 3.5 ? 'Very High' : num >= 2.1 ? 'High Activity' : num >= 1.3 ? 'Moderate' : 'Inactive';
                  color = num >= 3.5 ? 'text-red-700' : num >= 2.1 ? 'text-amber-700' : 'text-green-700';
                }
                if (name === 'BASFI') {
                  interp = num >= 6 ? 'Severe Disability' : num >= 4 ? 'Moderate' : 'Mild';
                  color = num >= 6 ? 'text-red-700' : num >= 4 ? 'text-amber-700' : 'text-green-700';
                }
                return (
                  <div key={name} className="text-center bg-slate-50 rounded-lg p-3 border border-slate-200">
                    <div className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-1">{name}</div>
                    <div className={`text-2xl font-bold ${color} my-1`}>{val}</div>
                    {interp && <div className={`text-[10px] font-semibold ${color}`}>{interp}</div>}
                  </div>
                );
              })}
            </div>
            {allScoreEntries.length > Object.keys(latestScores).length && (
              <div className="border-t border-slate-100 pt-2">
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-1">Score History</div>
                <div className="flex flex-wrap gap-2">
                  {allScoreEntries.map((e, i) => (
                    <span key={i} className="text-[10px] bg-amber-50 border border-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                      {safeFormat(e.date, 'dd MMM yy')} · {e.key}: <strong>{e.val}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Section>
        )}

        {/* ── J: Specialist Referrals ── */}
        <Section icon={Send} title="Specialist Referrals" accent="cyan" letter="J">
          {referrals.length === 0
            ? <EmptyState msg="No specialist referrals recorded." />
            : (
              <div className="space-y-2">
                {referrals.map((r: any) => (
                  <div key={r.id} className="border border-slate-200 rounded-lg p-3 flex gap-3 items-start">
                    <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${statusDot(r.status)}`} />
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-[11px] font-bold text-slate-800 capitalize">{r.type}</span>
                        <Badge variant="outline" className={`text-[10px] ${urgencyBadge(r.priority)}`}>{r.priority}</Badge>
                        <Badge variant="outline" className="text-[10px]">{r.status}</Badge>
                        {r.scheduledDate && <span className="text-[10px] text-slate-500">{safeFormat(r.scheduledDate, 'dd MMM yyyy')}</span>}
                      </div>
                      <p className="text-[11px] text-slate-700">{r.reason}</p>
                      <div className="flex gap-4 mt-1">
                        {r.assignedTo && <span className="text-[10px] text-slate-500">Assigned to: <strong>{r.assignedTo}</strong></span>}
                        {r.notes && <span className="text-[10px] text-slate-500 italic">{r.notes}</span>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </Section>

        {/* ── K: Physiotherapy Program ── */}
        <Section icon={Dumbbell} title="Physiotherapy Exercise Program" accent="lime" letter="K">
          {exerciseManuals.length === 0
            ? <EmptyState msg="No exercise program prescribed." />
            : exerciseManuals.map((em: any) => (
              <div key={em.id} className="mb-4 last:mb-0">
                <div className="flex justify-between items-start mb-2 flex-wrap gap-2">
                  <div>
                    <h4 className="text-[13px] font-bold text-slate-800">{em.title}</h4>
                    <div className="flex gap-3 mt-0.5">
                      {em.frequency && <span className="text-[10px] bg-lime-50 border border-lime-200 text-lime-800 px-2 py-0.5 rounded">{em.frequency}</span>}
                      {em.duration && <span className="text-[10px] bg-lime-50 border border-lime-200 text-lime-800 px-2 py-0.5 rounded">{em.duration} per session</span>}
                      <Badge variant="outline" className="text-[10px]">{em.status}</Badge>
                    </div>
                  </div>
                  {em.nextReviewDate && <span className="text-[10px] text-slate-500">Review: {safeFormat(em.nextReviewDate, 'dd MMM yyyy')}</span>}
                </div>
                {em.goals && <p className="text-[11px] text-slate-700 mb-2 bg-slate-50 rounded p-2 border border-slate-100"><strong>Goals: </strong>{em.goals}</p>}
                {Array.isArray(em.exercises) && em.exercises.length > 0 && (
                  <div className="space-y-1.5 mb-2">
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-1">Exercise Prescription</div>
                    {em.exercises.map((ex: any, i: number) => (
                      <div key={i} className="flex gap-3 items-start bg-slate-50 border border-slate-100 rounded p-2">
                        <span className="text-[10px] font-mono bg-lime-100 text-lime-800 border border-lime-200 px-1.5 py-0.5 rounded shrink-0">{i + 1}</span>
                        <div>
                          <div className="text-[11px] font-semibold text-slate-800">{ex.name}
                            {ex.sets && <span className="ml-2 font-normal text-slate-600">— {ex.sets}</span>}
                          </div>
                          {ex.notes && <div className="text-[10px] text-slate-500 mt-0.5">{ex.notes}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {em.precautions && (
                  <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded p-2 mb-2">
                    <ShieldAlert className="inline h-3 w-3 mr-1" /><strong>Precautions: </strong>{em.precautions}
                  </div>
                )}
                {em.progressNotes && (
                  <div className="text-[11px] text-green-800 bg-green-50 border border-green-100 rounded p-2">
                    <CheckCircle2 className="inline h-3 w-3 mr-1" /><strong>Progress Notes: </strong>{em.progressNotes}
                  </div>
                )}
              </div>
            ))}
        </Section>

        {/* ── L: Nutrition & Diet Plan ── */}
        <Section icon={Salad} title="Nutrition & Dietary Management" accent="orange" letter="L">
          {dietCharts.length === 0
            ? <EmptyState msg="No diet plan prescribed." />
            : dietCharts.map((dc: any) => (
              <div key={dc.id} className="mb-4 last:mb-0">
                <div className="flex justify-between items-start mb-2">
                  <h4 className="text-[13px] font-bold text-slate-800">{dc.title}</h4>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px]">{dc.status}</Badge>
                    {dc.nextReviewDate && <span className="text-[10px] text-slate-500">Review: {safeFormat(dc.nextReviewDate, 'dd MMM yyyy')}</span>}
                  </div>
                </div>
                {dc.goals && <p className="text-[11px] text-slate-700 mb-3 bg-slate-50 rounded p-2 border border-slate-100"><strong>Goals: </strong>{dc.goals}</p>}
                {dc.restrictions && (
                  <div className="text-[11px] text-red-800 bg-red-50 border border-red-200 rounded p-2 mb-3">
                    <AlertTriangle className="inline h-3 w-3 mr-1" /><strong>Dietary Restrictions: </strong>{dc.restrictions}
                  </div>
                )}
                {Array.isArray(dc.meals) && dc.meals.length > 0 && (
                  <div className="mb-3">
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mb-1.5">Daily Meal Plan</div>
                    <div className="space-y-1.5">
                      {dc.meals.map((m: any, i: number) => (
                        <div key={i} className="flex gap-3 items-start bg-orange-50/50 border border-orange-100 rounded p-2">
                          <span className="text-[10px] font-bold text-orange-700 bg-orange-100 px-2 py-0.5 rounded shrink-0 min-w-[90px] text-center">{m.timing}</span>
                          <div>
                            <div className="text-[11px] font-semibold text-slate-700">{m.meal}</div>
                            <div className="text-[11px] text-slate-600">{m.description}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  {dc.antiInflammatoryFoods && (
                    <div className="bg-green-50 border border-green-100 rounded p-2">
                      <div className="text-[10px] font-bold text-green-700 mb-1">Foods to Emphasise</div>
                      <p className="text-[11px] text-green-900">{dc.antiInflammatoryFoods}</p>
                    </div>
                  )}
                  {dc.foodsToAvoid && (
                    <div className="bg-red-50 border border-red-100 rounded p-2">
                      <div className="text-[10px] font-bold text-red-700 mb-1">Foods to Avoid</div>
                      <p className="text-[11px] text-red-900">{dc.foodsToAvoid}</p>
                    </div>
                  )}
                  {dc.hydration && (
                    <div className="bg-blue-50 border border-blue-100 rounded p-2">
                      <div className="text-[10px] font-bold text-blue-700 mb-1">Hydration</div>
                      <p className="text-[11px] text-blue-900">{dc.hydration}</p>
                    </div>
                  )}
                  {dc.supplements && (
                    <div className="bg-purple-50 border border-purple-100 rounded p-2">
                      <div className="text-[10px] font-bold text-purple-700 mb-1">Supplements</div>
                      <p className="text-[11px] text-purple-900">{dc.supplements}</p>
                    </div>
                  )}
                </div>
              </div>
            ))}
        </Section>

        {/* ── M: Injection & Biologic Log ── */}
        <Section icon={Syringe} title="Injection & Biologic Administration Log" accent="rose" letter="M">
          {injectionRecords.length === 0
            ? <EmptyState msg="No injection records on file." />
            : (
              <div className="space-y-2">
                {[...injectionRecords].sort((a, b) => new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime()).map((inj: any) => (
                  <div key={inj.id} className="border border-slate-200 rounded-lg p-3 flex gap-3 items-start">
                    <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${statusDot(inj.status)}`} />
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <span className="text-[11px] font-bold text-slate-800">{inj.injectionName}</span>
                        <span className="text-[10px] bg-rose-50 border border-rose-200 text-rose-700 px-1.5 py-0.5 rounded capitalize">{inj.injectionType}</span>
                        <Badge variant="outline" className="text-[10px]">{inj.status}</Badge>
                      </div>
                      <div className="grid grid-cols-2 gap-x-6">
                        <div>
                          <SRow label="Dosage" value={inj.dosage} />
                          <SRow label="Site" value={inj.site} />
                          <SRow label="Scheduled Date" value={safeFormat(inj.scheduledDate, 'dd MMM yyyy')} />
                          <SRow label="Administered" value={inj.administeredAt ? safeFormat(inj.administeredAt, 'dd MMM yyyy HH:mm') : 'Not yet administered'} />
                        </div>
                        <div>
                          <SRow label="Next Due" value={safeFormat(inj.nextDueDate, 'dd MMM yyyy')} />
                          <SRow label="Administered By" value={inj.administeredBy} />
                          <SRow label="Lot Number" value={inj.lotNumber} />
                          <SRow label="Reactions" value={inj.reactions ?? 'None'} />
                        </div>
                      </div>
                      {inj.notes && <p className="text-[11px] text-slate-500 mt-1 italic">{inj.notes}</p>}
                    </div>
                  </div>
                ))}
              </div>
            )}
        </Section>

        {/* ── N: Current Treatment Summary ── */}
        <Section icon={Pill} title="Current Treatment Summary" accent="teal" letter="N">
          <div className="grid grid-cols-2 gap-x-8 mb-3">
            <div>
              <SRow label="Current Medications" value={latestIntake?.currentMedications ?? '—'} />
              <SRow label="Known Allergies" value={
                patient.allergies
                  ? <span className="text-red-700 font-bold">{patient.allergies}</span>
                  : 'NKDA'
              } />
              <SRow label="Active Diagnoses" value={diagnoses.filter((d: any) => d.status === 'active').map((d: any) => d.condition).join(', ') || '—'} />
            </div>
            <div>
              <SRow label="Next Follow-up" value={safeFormat(latestConsultation?.followUpDate, 'dd MMM yyyy')} />
              <SRow label="Pending Test Orders" value={testOrders.filter((o: any) => o.status === 'pending').length || 'None'} />
              <SRow label="Active Injections" value={injectionRecords.filter((i: any) => i.status === 'scheduled').map((i: any) => i.injectionName).join(', ') || 'None scheduled'} />
            </div>
          </div>
          {latestConsultation?.treatmentPlan && (
            <div className="bg-teal-50 border border-teal-100 rounded p-3">
              <div className="text-[10px] font-bold text-teal-700 uppercase tracking-wide mb-1">Latest Treatment Plan</div>
              <p className="text-[11px] text-slate-700 whitespace-pre-line">{latestConsultation.treatmentPlan}</p>
            </div>
          )}
        </Section>

      </div>

      {/* Footer */}
      <div className="bg-slate-100 border-t border-slate-200 px-6 py-3 flex justify-between items-center">
        <div className="text-[9px] text-slate-400">Generated: {format(new Date(), 'dd MMM yyyy HH:mm')} · RheumaCare EMR · DNA Health Communications · CONFIDENTIAL</div>
        <div className="text-[9px] text-slate-400">Patient ID: #{patient.id} · {diagnoses.length} Dx · {consultations.length} Consultations · {testResults.length} Results</div>
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function PatientDocumentation() {
  const [selectedId, setSelectedId] = useState<number | 'all'>('all');
  const [printing, setPrinting] = useState(false);

  const { data: patients = [] } = useListPatients();

  const { data: allDiagnoses = [] } = useQuery({ queryKey: ['doc-diagnoses'], queryFn: () => fetch('/api/diagnoses').then(r => r.json()) });
  const { data: allConsultations = [] } = useQuery({ queryKey: ['doc-consultations'], queryFn: () => fetch('/api/consultations').then(r => r.json()) });
  const { data: allTestResults = [] } = useQuery({ queryKey: ['doc-test-results'], queryFn: () => fetch('/api/test-results').then(r => r.json()) });
  const { data: allTestOrders = [] } = useQuery({ queryKey: ['doc-test-orders'], queryFn: () => fetch('/api/test-orders').then(r => r.json()) });
  const { data: allIntakeForms = [] } = useQuery({ queryKey: ['doc-intake-forms'], queryFn: () => fetch('/api/intake-forms').then(r => r.json()) });
  const { data: allReferrals = [] } = useQuery({ queryKey: ['doc-referrals'], queryFn: () => fetch('/api/referrals').then(r => r.json()) });
  const { data: allExerciseManuals = [] } = useQuery({ queryKey: ['doc-exercise-manuals'], queryFn: () => fetch('/api/exercise-manuals').then(r => r.json()) });
  const { data: allDietCharts = [] } = useQuery({ queryKey: ['doc-diet-charts'], queryFn: () => fetch('/api/diet-charts').then(r => r.json()) });
  const { data: allInjectionRecords = [] } = useQuery({ queryKey: ['doc-injection-records'], queryFn: () => fetch('/api/injection-records').then(r => r.json()) });
  const { data: allAppointments = [] } = useQuery({ queryKey: ['doc-appointments'], queryFn: () => fetch('/api/appointments').then(r => r.json()) });

  const patientsList = patients as any[];

  const docsToShow = useMemo(() =>
    selectedId === 'all' ? patientsList : patientsList.filter(p => p.id === selectedId),
    [selectedId, patientsList]
  );

  const handlePrint = () => {
    setPrinting(true);
    setTimeout(() => { window.print(); setPrinting(false); }, 100);
  };

  return (
    <MainLayout>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .print-page { page-break-after: always; break-after: page; box-shadow: none !important; border: 1px solid #ccc !important; }
          body { font-size: 9px; }
          * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      {/* Page header */}
      <div className="no-print mb-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <FileText className="h-8 w-8 text-primary" />
            Patient Disease Documentation
          </h1>
          <p className="text-muted-foreground mt-1">
            Complete A–N clinical study records — demographics, consultations, labs, imaging, physio, nutrition, injections and more.
          </p>
        </div>
        <Button variant="outline" onClick={handlePrint} disabled={printing} className="shrink-0">
          <Printer className="mr-2 h-4 w-4" />
          {selectedId === 'all' ? `Print All (${patientsList.length})` : 'Print This Patient'}
        </Button>
      </div>

      <div className="flex gap-6">
        {/* Left: patient selector */}
        <div className="no-print w-64 shrink-0">
          <Card className="sticky top-4">
            <CardHeader className="py-3 px-4 border-b">
              <CardTitle className="text-sm flex items-center gap-2">
                <Users className="h-4 w-4" /> Patient List
              </CardTitle>
            </CardHeader>
            <CardContent className="p-2">
              <button
                onClick={() => setSelectedId('all')}
                className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors flex items-center justify-between ${
                  selectedId === 'all' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
                }`}
              >
                <span className="font-medium">All Patients</span>
                <Badge variant={selectedId === 'all' ? 'secondary' : 'outline'} className="text-[10px]">
                  {patientsList.length}
                </Badge>
              </button>

              <Separator className="my-2" />

              <div className="space-y-0.5 max-h-[60vh] overflow-y-auto">
                {patientsList.map((p: any) => {
                  const ptDiagnoses = (allDiagnoses as any[]).filter(d => d.patientId === p.id);
                  const active = selectedId === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => setSelectedId(p.id)}
                      className={`w-full text-left px-3 py-2.5 rounded-md transition-colors ${
                        active ? 'bg-primary/10 border border-primary/30' : 'hover:bg-muted'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="font-medium text-sm truncate">{p.firstName} {p.lastName}</div>
                        <ChevronRight className={`h-3 w-3 shrink-0 ${active ? 'text-primary' : 'text-muted-foreground'}`} />
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-0.5">#{p.id}</div>
                      {ptDiagnoses[0] && (
                        <div className="text-[10px] text-slate-500 mt-0.5 truncate">{ptDiagnoses[0].condition}</div>
                      )}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right: documents */}
        <div className="flex-1 min-w-0">
          {patientsList.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 border-2 border-dashed rounded-xl text-muted-foreground">
              <Users className="h-10 w-10 mb-3 opacity-30" />
              <p>Loading patient records…</p>
            </div>
          ) : (
            docsToShow.map((p: any, idx: number) => (
              <PatientDocument
                key={p.id}
                patient={p}
                diagnoses={(allDiagnoses as any[]).filter(d => d.patientId === p.id)}
                consultations={(allConsultations as any[]).filter(c => c.patientId === p.id)}
                testResults={(allTestResults as any[]).filter(r => r.patientId === p.id)}
                testOrders={(allTestOrders as any[]).filter(o => o.patientId === p.id)}
                intakeForms={(allIntakeForms as any[]).filter(f => f.patientId === p.id)}
                referrals={(allReferrals as any[]).filter(r => r.patientId === p.id)}
                exerciseManuals={(allExerciseManuals as any[]).filter(e => e.patientId === p.id)}
                dietCharts={(allDietCharts as any[]).filter(d => d.patientId === p.id)}
                injectionRecords={(allInjectionRecords as any[]).filter(i => i.patientId === p.id)}
                appointments={(allAppointments as any[]).filter(a => a.patientId === p.id)}
                serial={idx + 1}
              />
            ))
          )}

          {selectedId === 'all' && patientsList.length > 0 && (
            <div className="no-print mt-4 p-4 bg-slate-50 rounded-xl border text-center text-sm text-muted-foreground">
              <span className="font-semibold text-slate-700">{patientsList.length} patients documented</span>
              &nbsp;·&nbsp; {(allDiagnoses as any[]).length} diagnoses
              &nbsp;·&nbsp; {(allConsultations as any[]).length} consultations
              &nbsp;·&nbsp; {(allTestResults as any[]).length} lab results
              &nbsp;·&nbsp; {(allInjectionRecords as any[]).length} injections
              &nbsp;·&nbsp; {(allDietCharts as any[]).length} diet plans
              &nbsp;·&nbsp; {(allExerciseManuals as any[]).length} exercise programs
            </div>
          )}
        </div>
      </div>
    </MainLayout>
  );
}
