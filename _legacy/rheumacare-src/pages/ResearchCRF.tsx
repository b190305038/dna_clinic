import React, { useMemo } from 'react';
import { useRoute, useLocation } from 'wouter';
import { MainLayout } from '@/components/layout/MainLayout';
import {
  useGetConsultation, useGetPatient, useListDiagnoses,
  useListTestResults, useListIntakeForms, getGetPatientQueryKey,
} from '@workspace/api-client-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  ArrowLeft, Printer, FileText, User, Activity, FlaskConical,
  Stethoscope, CheckCircle2, XCircle, ClipboardList, AlertTriangle,
} from 'lucide-react';
import { format, parseISO, differenceInYears } from 'date-fns';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function parseScores(notes: string): Record<string, { score: string; label: string }> {
  const match = notes?.match(/^\[Scores: ([^\]]+)\]/);
  if (!match) return {};
  const entries: Record<string, { score: string; label: string }> = {};
  match[1].split(' | ').forEach(s => {
    const colonIdx = s.lastIndexOf(':');
    if (colonIdx === -1) return;
    const name = s.slice(0, colonIdx).trim();
    const rest = s.slice(colonIdx + 1).trim();
    const parenMatch = rest.match(/^([\d.]+) \((.+)\)$/);
    entries[name] = { score: parenMatch?.[1] ?? rest, label: parenMatch?.[2] ?? '' };
  });
  return entries;
}

function hasResearchConsent(notes: string): boolean {
  return notes?.includes('[RESEARCH_CONSENT: APLAR_SPA_REGISTRY]') ?? false;
}

function calcAge(dob: string): number {
  try { return differenceInYears(new Date(), parseISO(dob)); } catch { return 0; }
}

function formatDate(d: string): string {
  try { return format(parseISO(d), 'dd MMM yyyy'); } catch { return d ?? '—'; }
}

// SpA type detection from ICD codes
function detectSpaTypes(codes: string[]) {
  const has = (prefix: string) => codes.some(c => c.startsWith(prefix));
  return {
    axialAs:       has('FA91') || has('M45'),
    peripheralSpa: has('FA92.2') || has('FA95'),
    psa:           has('FA92.0') || has('FA92.1') || has('L40') || has('M07'),
    ibd:           has('FA93') || has('K51') || has('K50'),
    reactive:      has('FA94') || has('M02'),
    undiff:        has('FA96') || has('M46'),
    mixed:         codes.some(c => c.startsWith('FA9') && !['FA91','FA92','FA93','FA94','FA95','FA96'].some(p => c.startsWith(p))),
  };
}

function YesNo({ yes }: { yes: boolean }) {
  return yes
    ? <span className="flex items-center gap-1 text-green-700 font-semibold"><CheckCircle2 className="h-4 w-4" /> Yes</span>
    : <span className="flex items-center gap-1 text-muted-foreground"><XCircle className="h-4 w-4" /> No</span>;
}

function Row({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div className="flex justify-between py-1.5 border-b border-border/30 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium max-w-[60%] text-right">{value ?? '—'}</span>
    </div>
  );
}

// Disease activity classification helpers
function basdaiClass(score: number): { label: string; color: string } {
  if (score >= 4) return { label: 'Active Disease', color: 'text-red-700 bg-red-50 border-red-200' };
  if (score >= 2) return { label: 'Moderate', color: 'text-amber-700 bg-amber-50 border-amber-200' };
  return { label: 'Inactive', color: 'text-green-700 bg-green-50 border-green-200' };
}

function asdasClass(score: number): { label: string; color: string } {
  if (score >= 3.5) return { label: 'Very High Activity', color: 'text-red-700 bg-red-50 border-red-200' };
  if (score >= 2.1) return { label: 'High Activity', color: 'text-orange-700 bg-orange-50 border-orange-200' };
  if (score >= 1.3) return { label: 'Moderate Activity', color: 'text-amber-700 bg-amber-50 border-amber-200' };
  return { label: 'Inactive', color: 'text-green-700 bg-green-50 border-green-200' };
}

function das28Class(score: number): { label: string; color: string } {
  if (score >= 5.1) return { label: 'High Activity', color: 'text-red-700 bg-red-50 border-red-200' };
  if (score >= 3.2) return { label: 'Moderate Activity', color: 'text-amber-700 bg-amber-50 border-amber-200' };
  if (score >= 2.6) return { label: 'Low Activity', color: 'text-yellow-700 bg-yellow-50 border-yellow-200' };
  return { label: 'Remission', color: 'text-green-700 bg-green-50 border-green-200' };
}

// ─────────────────────────────────────────────────────────────────────────────
// Main component
// ─────────────────────────────────────────────────────────────────────────────
export default function ResearchCRF() {
  const [, params] = useRoute('/consultations/:id/research-crf');
  const [, navigate] = useLocation();
  const consultationId = parseInt(params?.id ?? '0', 10);

  const { data: consultation, isLoading: loadingConsult } = useGetConsultation(consultationId);
  const { data: allDiagnoses } = useListDiagnoses();
  const { data: allTestResults } = useListTestResults();
  const { data: allIntakeForms } = useListIntakeForms();

  const patientId = (consultation as any)?.patientId ?? 0;

  const { data: patient, isLoading: loadingPatient } = useGetPatient(
    patientId,
    { query: { enabled: !!patientId, queryKey: getGetPatientQueryKey(patientId) } }
  );

  const diagnoses = useMemo(() =>
    (allDiagnoses as any[])?.filter((d: any) => d.consultationId === consultationId) ?? [],
    [allDiagnoses, consultationId]
  );

  const latestIntake = useMemo(() => {
    const forms = (allIntakeForms as any[])?.filter((f: any) => f.patientId === patientId) ?? [];
    return forms.sort((a: any, b: any) => b.id - a.id)[0];
  }, [allIntakeForms, patientId]);

  const labResults = useMemo(() => {
    const results = (allTestResults as any[])?.filter((r: any) => r.patientId === patientId) ?? [];
    const relevant = ['esr', 'crp', 'c-reactive', 'rheumatoid', 'hla-b27', 'hla b27', 'uric', 'anti-ccp'];
    return results.filter((r: any) => relevant.some(k => r.testName?.toLowerCase().includes(k)));
  }, [allTestResults, patientId]);

  const scores = useMemo(() =>
    parseScores((consultation as any)?.doctorNotes ?? ''),
    [consultation]
  );

  const icdCodes = useMemo(() =>
    diagnoses.map((d: any) => d.icdCode as string),
    [diagnoses]
  );

  const spaTypes = useMemo(() => detectSpaTypes(icdCodes), [icdCodes]);

  const isLoading = loadingConsult || loadingPatient;

  if (isLoading) {
    return (
      <MainLayout>
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="flex flex-col items-center gap-3 text-muted-foreground">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            <p className="text-sm">Loading research CRF…</p>
          </div>
        </div>
      </MainLayout>
    );
  }

  if (!consultation) {
    return (
      <MainLayout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
          <FileText className="h-16 w-16 text-muted-foreground opacity-30" />
          <h2 className="text-xl font-semibold">Consultation not found</h2>
          <Button variant="outline" onClick={() => navigate('/consultations')}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Consultations
          </Button>
        </div>
      </MainLayout>
    );
  }

  const c = consultation as any;
  const p = patient as any;

  if (!hasResearchConsent(c.doctorNotes)) {
    return (
      <MainLayout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 max-w-md mx-auto text-center">
          <AlertTriangle className="h-16 w-16 text-amber-400 opacity-70" />
          <h2 className="text-xl font-semibold">No Research Consent Recorded</h2>
          <p className="text-muted-foreground text-sm">
            This consultation does not have a recorded APLAR SpA Registry research consent.
            Consent must be obtained from the patient during the consultation before generating a research CRF.
          </p>
          <Button variant="outline" onClick={() => navigate('/consultations')}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Back to Consultations
          </Button>
        </div>
      </MainLayout>
    );
  }

  const patientName = p ? `${p.firstName} ${p.lastName}` : `Patient #${c.patientId}`;
  const consultDate = formatDate(c.createdAt);
  const slNo = String(c.id).padStart(5, '0');
  const age = p?.dateOfBirth ? calcAge(p.dateOfBirth) : null;

  const bmi = latestIntake?.heightCm && latestIntake?.weightKg
    ? (latestIntake.weightKg / Math.pow(latestIntake.heightCm / 100, 2)).toFixed(1)
    : null;

  // Main disease activity badge
  const basdaiScore = scores['BASDAI'] ? parseFloat(scores['BASDAI'].score) : null;
  const asdasScore = scores['ASDAS-CRP'] ? parseFloat(scores['ASDAS-CRP'].score) : null;
  const das28Score = scores['DAS28-CRP'] ? parseFloat(scores['DAS28-CRP'].score) : null;

  const primaryScoreClass = basdaiScore !== null
    ? basdaiClass(basdaiScore)
    : asdasScore !== null
      ? asdasClass(asdasScore)
      : das28Score !== null
        ? das28Class(das28Score)
        : null;

  return (
    <MainLayout>
      {/* Print styles */}
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .print-break { page-break-before: always; }
          body { font-size: 11px; }
        }
      `}</style>

      {/* Top action bar */}
      <div className="no-print flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/consultations')}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Back
          </Button>
          <Separator orientation="vertical" className="h-6" />
          <div>
            <h1 className="text-lg font-bold">APLAR Research CRF</h1>
            <p className="text-xs text-muted-foreground">{patientName} · {consultDate}</p>
          </div>
        </div>
        <Button onClick={() => window.print()} variant="outline">
          <Printer className="mr-2 h-4 w-4" /> Print CRF
        </Button>
      </div>

      <div className="max-w-4xl mx-auto space-y-6 pb-12">

        {/* ── HEADER ─────────────────────────────────────────────────────── */}
        <Card className="border-2 border-primary/30 bg-primary/3">
          <CardContent className="pt-6 pb-5 text-center space-y-1">
            <p className="font-bold text-base">Development of Asia Pacific League of Associations for Rheumatology</p>
            <p className="font-bold text-base">Spondyloarthritis Registry in Bangladesh</p>
            <p className="font-semibold text-sm text-muted-foreground mt-1">APLAR মাজা ব্যথা বাত রোগ নিবন্ধকরণ</p>
            <Separator className="my-3" />
            <p className="font-semibold text-sm">Case Report Form (CRF) — PsA &amp; SpA</p>
            <div className="flex justify-center gap-8 mt-3 text-sm">
              <span><strong>SL No:</strong> {slNo}</span>
              <span><strong>Date:</strong> {consultDate}</span>
              <span><strong>Patient:</strong> {patientName}</span>
            </div>
          </CardContent>
        </Card>

        {/* ── CONSENT ────────────────────────────────────────────────────── */}
        <Card className="border-green-200 bg-green-50/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2 text-green-800">
              <CheckCircle2 className="h-4 w-4" />
              Verbal Consent to Participate in Research Study
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm space-y-2 text-green-900">
            <p>
              The patient has given <strong>verbal consent</strong> to participate in the APLAR Spondyloarthritis Registry study
              in Bangladesh. Their medical information, clinical descriptions, and laboratory test results will be kept
              confidential and used for research purposes only, in accordance with Bangabandhu Sheikh Mujib Medical University
              research protocols.
            </p>
            <div className="grid grid-cols-3 gap-4 pt-2 text-xs border-t border-green-200">
              <div><strong>Participant:</strong> {patientName}</div>
              <div><strong>Date:</strong> {consultDate}</div>
              <div><strong>Institution:</strong> Modern One-Stop Arthritis Care &amp; Research Centre, Road 8, Block B, Dhaka</div>
            </div>
          </CardContent>
        </Card>

        {/* ── SECTION A: PATIENT INFORMATION ─────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3 border-b bg-muted/30">
            <CardTitle className="flex items-center gap-2 text-base">
              <User className="h-4 w-4 text-primary" />
              A. Patient Information
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8">
              <div>
                <Row label="1. Patient Name" value={patientName} />
                <Row label="2. Race" value="9 – Bangladeshi" />
                <Row label="3. Age" value={age ? `${age} years` : undefined} />
                <Row label="4. Sex" value={p?.gender ?? undefined} />
                <Row label="5. Blood Group" value={p?.bloodGroup ?? undefined} />
                <Row label="6. Phone" value={p?.phone ?? undefined} />
                <Row label="7. Address / City" value={p?.city ?? p?.address ?? undefined} />
              </div>
              <div>
                <Row label="8. Height" value={latestIntake?.heightCm ? `${latestIntake.heightCm} cm` : undefined} />
                <Row label="9. Weight" value={latestIntake?.weightKg ? `${latestIntake.weightKg} kg` : undefined} />
                <Row label="10. BMI" value={bmi ?? undefined} />
                <Row label="11. Blood Pressure" value={latestIntake?.bloodPressure ?? undefined} />
                <Row label="12. Pain Scale (NRS 0–10)" value={latestIntake?.painScale ?? undefined} />
                <Row label="13. Smoking" value={latestIntake?.smokingStatus ?? undefined} />
                <Row label="14. Alcohol" value={latestIntake?.alcoholUse ?? undefined} />
                <Row label="15. Exercise Frequency" value={latestIntake?.exerciseFrequency ?? undefined} />
              </div>
            </div>

            {(latestIntake?.chiefComplaint || latestIntake?.allergies || latestIntake?.currentMedications) && (
              <div className="mt-4 space-y-2 pt-3 border-t">
                {latestIntake?.chiefComplaint && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Chief Complaint</p>
                    <p className="text-sm">{latestIntake.chiefComplaint}</p>
                  </div>
                )}
                {latestIntake?.allergies && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Allergies</p>
                    <p className="text-sm">{latestIntake.allergies}</p>
                  </div>
                )}
                {latestIntake?.currentMedications && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Ongoing Medications (Q31)</p>
                    <p className="text-sm whitespace-pre-wrap">{latestIntake.currentMedications}</p>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── SECTION A.2: SpA TYPE ───────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3 border-b bg-muted/30">
            <CardTitle className="text-base flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-primary" />
              Q24. SpA Type Currently Diagnosed (CASPAR / ASAS Criteria)
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs uppercase text-muted-foreground border-b">
                  <th className="text-left pb-2">SpA Subtype</th>
                  <th className="text-left pb-2">ICD-11 / Status</th>
                  <th className="pb-2">Present?</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/30">
                {[
                  { label: 'ASAS axial SpA / Ankylosing Spondylitis (AS)', code: 'FA91.x / M45', yes: spaTypes.axialAs },
                  { label: 'ASAS peripheral SpA', code: 'FA92.2 / M46', yes: spaTypes.peripheralSpa },
                  { label: 'SpA associated with Psoriasis (PsA)', code: 'FA92.0–1 / L40.5 / M07', yes: spaTypes.psa },
                  { label: 'SpA associated with IBD', code: 'FA93 / K50–K51', yes: spaTypes.ibd },
                  { label: 'Reactive Arthritis (ReA)', code: 'FA94 / M02', yes: spaTypes.reactive },
                  { label: 'Undifferentiated SpA (uSpA)', code: 'FA96 / M46', yes: spaTypes.undiff },
                ].map(row => (
                  <tr key={row.label} className="py-1">
                    <td className="py-2 pr-4">{row.label}</td>
                    <td className="py-2 pr-4 text-xs text-muted-foreground font-mono">{row.code}</td>
                    <td className="py-2"><YesNo yes={row.yes} /></td>
                  </tr>
                ))}
              </tbody>
            </table>

            {diagnoses.length > 0 && (
              <div className="mt-4 pt-3 border-t">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">All Recorded Diagnoses</p>
                <div className="space-y-1">
                  {diagnoses.map((d: any) => (
                    <div key={d.id} className="flex items-center gap-2 text-sm">
                      <Badge variant="outline" className="font-mono text-[10px]">{d.icdCode}</Badge>
                      <span>{d.condition}</span>
                      {d.severity && <Badge variant="secondary" className="text-[10px]">{d.severity}</Badge>}
                      {d.onsetDate && <span className="text-xs text-muted-foreground">onset: {formatDate(d.onsetDate)}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── SECTION B: DISEASE ACTIVITY INSTRUMENTS ────────────────────── */}
        <Card>
          <CardHeader className="pb-3 border-b bg-muted/30">
            <CardTitle className="text-base flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              B. Core Set of SM-ARDs and Physical Function (Disease Activity Indices)
            </CardTitle>
            <CardDescription>Scores recorded at this visit (Baseline / Visit date: {consultDate})</CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {Object.keys(scores).length === 0 ? (
              <p className="text-sm text-muted-foreground italic py-4 text-center">
                No instrument scores were recorded for this consultation.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs uppercase text-muted-foreground border-b">
                    <th className="text-left pb-2">Instrument (Q No.)</th>
                    <th className="text-left pb-2">Score (Baseline)</th>
                    <th className="text-left pb-2">Classification</th>
                    <th className="text-left pb-2">Longitudinal Track</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {[
                    { key: 'BASDAI', q: 'Q36', unit: '0–10', next: 'M3, M6, M12, M24, M36, M48, M60' },
                    { key: 'BASFI', q: 'Q37', unit: '0–10', next: 'M3, M6, M12, M24, M36, M48, M60' },
                    { key: 'ASDAS-CRP', q: 'Q55', unit: 'Index', next: 'M3, M6, M9, M12, M24, M36, M48, M60' },
                    { key: 'DAS28-CRP', q: '—', unit: '0–9.4', next: 'M3, M6, M12, M24' },
                    { key: 'DAS28-ESR', q: '—', unit: '0–9.4', next: 'M3, M6, M12, M24' },
                    { key: 'HAQ-DI', q: 'Q59', unit: '0–3', next: 'M3, M6, M9, M12, M24, M36, M48, M60' },
                    { key: 'SLEDAI-2K', q: '—', unit: '0–105', next: 'M3, M6, M12, M24' },
                    { key: 'FIQ-R', q: '—', unit: '0–100', next: 'M3, M6, M12, M24' },
                  ].filter(row => scores[row.key]).map(row => {
                    const s = scores[row.key];
                    return (
                      <tr key={row.key}>
                        <td className="py-2 pr-4 font-medium">{row.key} <span className="text-xs text-muted-foreground font-normal">({row.q})</span></td>
                        <td className="py-2 pr-4 font-mono font-bold">{s.score}</td>
                        <td className="py-2 pr-4">
                          {s.label ? (
                            <Badge variant="outline" className={`text-[10px] ${
                              s.label.toLowerCase().includes('remission') || s.label.toLowerCase().includes('low') || s.label.toLowerCase().includes('mild') || s.label.toLowerCase().includes('inactive')
                                ? 'border-green-300 text-green-700'
                                : s.label.toLowerCase().includes('moderate')
                                  ? 'border-amber-300 text-amber-700'
                                  : 'border-red-300 text-red-700'
                            }`}>{s.label}</Badge>
                          ) : '—'}
                        </td>
                        <td className="py-2 text-xs text-muted-foreground">{row.next}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* Pain NRS from intake */}
            {latestIntake?.painScale != null && (
              <div className="mt-4 pt-3 border-t grid grid-cols-3 gap-4 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Q41. Pain NRS (0–10)</p>
                  <p className="font-mono font-bold text-lg">{latestIntake.painScale}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Q43. Patient Global Assessment</p>
                  <p className="text-muted-foreground text-xs italic">See consultation notes</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Q45. Fatigue</p>
                  <p className="text-muted-foreground text-xs italic">See BASDAI Q1</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── SECTION C: CLINICAL RECORD ──────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3 border-b bg-muted/30">
            <CardTitle className="text-base flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-primary" />
              C. Core Set of Clinical Record Keeping
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-5">

            {/* Affected body parts */}
            {c.affectedBodyParts?.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                  Q46. Affected / Peripheral Joints (68/66 JPG)
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {c.affectedBodyParts.map((part: string) => (
                    <Badge key={part} variant="outline" className="bg-destructive/5 border-destructive/30 text-destructive text-xs">
                      {part}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Clinical findings */}
            {c.clinicalFindings && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Clinical Findings</p>
                <p className="text-sm whitespace-pre-wrap bg-muted/30 rounded p-3">{c.clinicalFindings}</p>
              </div>
            )}

            {/* Lab results */}
            {labResults.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                  Q53. Acute Phase Reactants &amp; Serology
                </p>
                <table className="w-full text-sm border rounded-lg overflow-hidden">
                  <thead className="bg-muted/40">
                    <tr className="text-xs uppercase text-muted-foreground">
                      <th className="text-left px-3 py-2">Test</th>
                      <th className="text-left px-3 py-2">Result</th>
                      <th className="text-left px-3 py-2">Unit</th>
                      <th className="text-left px-3 py-2">Ref Range</th>
                      <th className="text-left px-3 py-2">Date</th>
                      <th className="text-left px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/30">
                    {labResults.map((r: any) => (
                      <tr key={r.id} className="hover:bg-muted/10">
                        <td className="px-3 py-2 font-medium">{r.testName}</td>
                        <td className="px-3 py-2 font-mono font-semibold">{r.result}</td>
                        <td className="px-3 py-2 text-muted-foreground">{r.unit ?? '—'}</td>
                        <td className="px-3 py-2 text-muted-foreground text-xs">{r.referenceRange ?? '—'}</td>
                        <td className="px-3 py-2 text-xs">{r.testedAt ? formatDate(r.testedAt) : '—'}</td>
                        <td className="px-3 py-2">
                          <Badge variant={r.status === 'abnormal' ? 'destructive' : 'secondary'} className="text-[10px]">
                            {r.status ?? 'pending'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── SECTION D: TREATMENT ────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-3 border-b bg-muted/30">
            <CardTitle className="text-base flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-primary" />
              D. Core Set of Disease-Controlling Anti-Rheumatic Treatments
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Provisional Diagnosis</p>
              <p className="text-sm font-medium">{c.provisionalDiagnosis || '—'}</p>
            </div>
            {c.treatmentPlan && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Treatment Plan (Q31. Ongoing Treatment)</p>
                <pre className="text-sm whitespace-pre-wrap bg-muted/30 rounded p-3 font-sans">{c.treatmentPlan}</pre>
              </div>
            )}
            {c.followUpDate && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Follow-up Date</p>
                <p className="text-sm font-medium">{formatDate(c.followUpDate)}</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── DISEASE ACTIVITY SUMMARY ────────────────────────────────────── */}
        <Card className="border-amber-200 bg-amber-50/40">
          <CardHeader className="pb-3 border-b border-amber-200">
            <CardTitle className="text-base flex items-center gap-2 text-amber-900">
              <Activity className="h-4 w-4" />
              Disease Activity Summary
            </CardTitle>
            <CardDescription className="text-amber-700 text-xs">
              Scores below are for site reference. Longitudinal calculation performed automatically by the online data platform.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <table className="w-full text-sm mb-4">
              <thead>
                <tr className="text-xs uppercase text-muted-foreground border-b border-amber-200">
                  <th className="text-left pb-2">Measure</th>
                  <th className="text-left pb-2">Baseline Score</th>
                  <th className="text-left pb-2">Classification</th>
                  <th className="text-left pb-2">Threshold</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-amber-100">
                {basdaiScore !== null && (() => {
                  const cls = basdaiClass(basdaiScore);
                  return (
                    <tr>
                      <td className="py-2 font-medium">BASDAI (Q36)</td>
                      <td className="py-2 font-mono font-bold">{basdaiScore.toFixed(1)}</td>
                      <td className="py-2"><span className={`px-2 py-0.5 rounded text-xs font-semibold border ${cls.color}`}>{cls.label}</span></td>
                      <td className="py-2 text-xs text-muted-foreground">≥4 = Active; biologic eligibility review</td>
                    </tr>
                  );
                })()}
                {asdasScore !== null && (() => {
                  const cls = asdasClass(asdasScore);
                  return (
                    <tr>
                      <td className="py-2 font-medium">ASDAS-CRP (Q55)</td>
                      <td className="py-2 font-mono font-bold">{asdasScore.toFixed(2)}</td>
                      <td className="py-2"><span className={`px-2 py-0.5 rounded text-xs font-semibold border ${cls.color}`}>{cls.label}</span></td>
                      <td className="py-2 text-xs text-muted-foreground">≥3.5=Very High; 2.1–3.5=High; 1.3–2.1=Moderate; &lt;1.3=Inactive</td>
                    </tr>
                  );
                })()}
                {das28Score !== null && (() => {
                  const cls = das28Class(das28Score);
                  return (
                    <tr>
                      <td className="py-2 font-medium">DAS28-CRP</td>
                      <td className="py-2 font-mono font-bold">{das28Score.toFixed(2)}</td>
                      <td className="py-2"><span className={`px-2 py-0.5 rounded text-xs font-semibold border ${cls.color}`}>{cls.label}</span></td>
                      <td className="py-2 text-xs text-muted-foreground">≥5.1=High; 3.2–5.1=Moderate; 2.6–3.2=Low; &lt;2.6=Remission</td>
                    </tr>
                  );
                })()}
                {scores['HAQ-DI'] && (
                  <tr>
                    <td className="py-2 font-medium">HAQ-DI (Q59)</td>
                    <td className="py-2 font-mono font-bold">{scores['HAQ-DI'].score}</td>
                    <td className="py-2"><Badge variant="outline" className="text-[10px]">{scores['HAQ-DI'].label || '—'}</Badge></td>
                    <td className="py-2 text-xs text-muted-foreground">0=No disability; 3=Severe</td>
                  </tr>
                )}
                {latestIntake?.painScale != null && (
                  <tr>
                    <td className="py-2 font-medium">Pain NRS (Q41)</td>
                    <td className="py-2 font-mono font-bold">{latestIntake.painScale}</td>
                    <td className="py-2 text-xs text-muted-foreground">{latestIntake.painScale >= 7 ? 'Severe' : latestIntake.painScale >= 4 ? 'Moderate' : 'Mild/None'}</td>
                    <td className="py-2 text-xs text-muted-foreground">0–10 NRS scale</td>
                  </tr>
                )}
              </tbody>
            </table>

            {/* Primary clinical alert */}
            {primaryScoreClass && (
              <div className={`p-3 rounded-lg border text-sm font-medium ${primaryScoreClass.color}`}>
                <strong>Disease Activity:</strong> {primaryScoreClass.label}
                {basdaiScore !== null && basdaiScore >= 4 && (
                  <p className="font-normal text-xs mt-1">
                    BASDAI ≥ 4 — Patient meets threshold for biologic therapy eligibility review (TNFi / IL-17i per APLAR SpA guidelines).
                  </p>
                )}
              </div>
            )}

            {/* Management plan note */}
            <div className="mt-4 pt-4 border-t border-amber-200">
              <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide mb-2">Management and Treatment Plan (Q60)</p>
              <div className="grid grid-cols-2 gap-4 text-xs text-amber-900">
                <div className="border border-amber-200 rounded p-2">
                  <p className="font-semibold mb-1">Change in management?</p>
                  <p className="text-muted-foreground">See treatment plan above</p>
                </div>
                <div className="border border-amber-200 rounded p-2">
                  <p className="font-semibold mb-1">Adherence to protocol?</p>
                  <p className="text-muted-foreground">To be assessed at follow-up visit</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── LONGITUDINAL NOTE ───────────────────────────────────────────── */}
        <Card className="border-dashed border-muted-foreground/30">
          <CardContent className="pt-5 pb-5">
            <p className="text-sm text-muted-foreground text-center">
              <strong>Note:</strong> This CRF captures Baseline data from the RheumaCare clinical consultation on <strong>{consultDate}</strong>.
              For full longitudinal follow-up visits (M3, M6, M9, M12, M24, M36, M48, M60), complete the paper-based CRF
              or export data to the REDCap online platform. Mobile: +88-01751-872727
            </p>
          </CardContent>
        </Card>

      </div>
    </MainLayout>
  );
}
