import React, { useState, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import {
  Brain, Loader2, Sparkles, AlertTriangle, FlaskConical, Pill, ChevronDown, ChevronUp,
  Plus, Check, ClipboardCopy, RefreshCw, Stethoscope, ShieldAlert, Activity, X,
} from 'lucide-react';

// ─── Types ──────────────────────────────────────────────────────────────────
export interface AIDiagnosis {
  icdCode: string;
  name: string;
  nameBn: string;
  confidence: 'high' | 'moderate' | 'low';
  rationale: string;
  keyFeatures: string[];
  urgency: 'routine' | 'urgent' | 'emergency';
}

export interface AIInvestigation {
  test: string;
  priority: 'urgent' | 'routine' | 'optional';
  rationale: string;
  category: string;
}

export interface AIMedication {
  drug: string;
  brandExamples: string;
  dose: string;
  route: string;
  duration: string;
  indication: string;
  precautions: string;
  monitoring: string;
}

export interface AISuggestions {
  clinicalImpression: string;
  differentialDiagnoses: AIDiagnosis[];
  investigations: AIInvestigation[];
  medications: AIMedication[];
  eprescriptionTemplate: string;
  redFlags: string[];
  nonPharmacological: string[];
  followUpRecommendation: string;
  referrals: string;
}

export interface AIReviewMetadata {
  id?: number | string;
  model?: string;
  provider?: string;
  createdAt?: string;
  reviewStatus?: 'draft' | 'pending' | 'approved' | 'reviewed' | 'rejected' | string;
  reviewer?: string;
  reviewerName?: string;
  reviewedAt?: string;
  disposition?: string;
  reviewNote?: string;
  /** Immutable provider response retained for review and audit. */
  rawContent?: string;
  rawOutput?: string;
}

export interface AIContext {
  patientAge?: number;
  patientGender?: string;
  symptoms?: string[];
  affectedParts?: string[];
  vitals?: Record<string, any>;
  chiefComplaint?: string;
  existingDiagnoses?: string[];
  medications?: string;
  allergies?: string;
}

// ─── Confidence badge colour ─────────────────────────────────────────────────
function ConfidenceBadge({ confidence }: { confidence: string }) {
  const map: Record<string, string> = {
    high: 'bg-green-100 text-green-800 border-green-200',
    moderate: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    low: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  return (
    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border capitalize ${map[confidence] ?? map.low}`}>
      {confidence}
    </span>
  );
}

function UrgencyDot({ urgency }: { urgency: string }) {
  if (urgency === 'emergency') return <span className="inline-block w-2 h-2 rounded-full bg-red-500" title="Emergency" />;
  if (urgency === 'urgent') return <span className="inline-block w-2 h-2 rounded-full bg-orange-400" title="Urgent" />;
  return <span className="inline-block w-2 h-2 rounded-full bg-green-400" title="Routine" />;
}

// ─── Main Panel ──────────────────────────────────────────────────────────────
interface AISuggestionPanelProps {
  context: AIContext;
  suggestions: AISuggestions | null;
  loading: boolean;
  error: string | null;
  onFetch: () => void;
  /** Called when doctor clicks "Add" on a diagnosis suggestion */
  onAddDiagnosis?: (icdCode: string, name: string) => void;
  /** Called when doctor adopts the AI treatment plan text */
  onAdoptTreatment?: (text: string) => void;
  /** Which sections to show */
  mode?: 'diagnoses' | 'prescription' | 'full';
  /** ICD codes already selected (to show ✓ instead of +) */
  selectedIcdCodes?: string[];
  metadata?: AIReviewMetadata | null;
  onReview?: (reviewStatus: 'approved' | 'rejected', rationale: string) => void | Promise<void>;
  reviewing?: boolean;
}

export function AISuggestionPanel({
  context,
  suggestions,
  loading,
  error,
  onFetch,
  onAddDiagnosis,
  onAdoptTreatment,
  mode = 'full',
  selectedIcdCodes = [],
  metadata,
  onReview,
  reviewing = false,
}: AISuggestionPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<'diagnoses' | 'tests' | 'meds' | 'rx'>('diagnoses');
  const [copied, setCopied] = useState(false);
  const [adoptedRx, setAdoptedRx] = useState(false);
  const [reviewRationale, setReviewRationale] = useState('');
  const [showRawContent, setShowRawContent] = useState(false);
  const isApproved = metadata?.reviewStatus === 'approved' && metadata?.disposition === 'accepted';
  const isRejected = metadata?.reviewStatus === 'rejected';
  const canTakeAction = isApproved;
  const isLegacyReviewed = metadata?.reviewStatus === 'reviewed';
  const reviewLabel = isApproved
    ? 'CLINICIAN APPROVED · ACCEPTED'
    : isRejected
      ? 'REJECTED'
      : isLegacyReviewed
        ? 'LEGACY REVIEWED · NOT ACCEPTED'
        : 'UNAPPROVED AI DRAFT';
  const statusClass = isApproved
    ? 'border-green-300 bg-green-50 text-green-800'
    : isRejected
      ? 'border-red-300 bg-red-50 text-red-800'
      : 'border-amber-300 bg-amber-50 text-amber-900';

  const handleCopyRx = () => {
    if (canTakeAction && suggestions?.eprescriptionTemplate) {
      navigator.clipboard.writeText(suggestions.eprescriptionTemplate).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
    }
  };

  const handleAdopt = () => {
    if (canTakeAction && suggestions?.eprescriptionTemplate && onAdoptTreatment) {
      onAdoptTreatment(suggestions.eprescriptionTemplate);
      setAdoptedRx(true);
      setTimeout(() => setAdoptedRx(false), 2000);
    }
  };

  const handleReview = async (reviewStatus: 'approved' | 'rejected') => {
    if (!reviewRationale.trim() || !onReview) return;
    await onReview(reviewStatus, reviewRationale.trim());
  };

  const TABS: { id: typeof activeTab; label: string; icon: React.ReactNode }[] = [
    { id: 'diagnoses', label: 'Diagnoses', icon: <Stethoscope className="h-3.5 w-3.5" /> },
    { id: 'tests', label: 'Investigations', icon: <FlaskConical className="h-3.5 w-3.5" /> },
    { id: 'meds', label: 'Medications', icon: <Pill className="h-3.5 w-3.5" /> },
    { id: 'rx', label: 'E-Prescription', icon: <ClipboardCopy className="h-3.5 w-3.5" /> },
  ];

  const filteredTabs = mode === 'diagnoses'
    ? TABS.filter(t => t.id === 'diagnoses' || t.id === 'tests')
    : mode === 'prescription'
    ? TABS.filter(t => t.id === 'meds' || t.id === 'rx')
    : TABS;

  return (
    <Card className="border-2 border-violet-200 bg-gradient-to-br from-violet-50/80 to-indigo-50/40 shadow-sm overflow-hidden">
      {/* Header */}
      <CardHeader className="py-3 px-4 border-b border-violet-100 bg-violet-50/60">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-violet-600 flex items-center justify-center">
              <Brain className="h-4 w-4 text-white" />
            </div>
            <div>
              <CardTitle className="text-sm font-bold text-violet-900 flex items-center gap-1.5">
                Gemini AI Clinical Assistant
                <Sparkles className="h-3.5 w-3.5 text-violet-400" />
              </CardTitle>
              <CardDescription className="text-[11px] text-violet-600 mt-0">
                AI suggestions are decision-support only — final call rests with the doctor
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1 border-violet-300 text-violet-700 hover:bg-violet-100"
              onClick={onFetch}
              disabled={loading}
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              {suggestions ? 'Re-analyse' : 'Analyse Patient'}
            </Button>
            <button onClick={() => setExpanded(e => !e)} className="text-violet-400 hover:text-violet-700 transition-colors p-1">
              {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="p-0">
          {/* Loading */}
          {loading && (
            <div className="flex flex-col items-center justify-center gap-3 py-10">
              <div className="relative">
                <div className="h-12 w-12 rounded-full border-4 border-violet-200 border-t-violet-600 animate-spin" />
                <Brain className="absolute inset-0 m-auto h-5 w-5 text-violet-600" />
              </div>
              <div className="text-center">
                <p className="text-sm font-medium text-violet-700">Gemini is analysing the patient...</p>
                <p className="text-xs text-violet-400 mt-0.5">Checking symptoms, vitals & history</p>
              </div>
            </div>
          )}

          {/* Error */}
          {!loading && error && (
            <div className="m-4 p-4 rounded-lg border border-red-200 bg-red-50 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-red-700">AI analysis failed</p>
                <p className="text-xs text-red-600 mt-0.5">{error}</p>
                <Button size="sm" variant="outline" className="mt-2 h-7 text-xs border-red-300 text-red-700" onClick={onFetch}>
                  Try Again
                </Button>
              </div>
            </div>
          )}

          {/* Empty state */}
          {!loading && !error && !suggestions && (
            <div className="flex flex-col items-center justify-center gap-3 py-8 px-4">
              <div className="h-12 w-12 rounded-full bg-violet-100 flex items-center justify-center">
                <Brain className="h-6 w-6 text-violet-400" />
              </div>
              <div className="text-center">
                <p className="text-sm font-medium text-violet-700">Ready to analyse</p>
                <p className="text-xs text-muted-foreground mt-0.5">Click "Analyse Patient" to get AI-powered differential diagnoses, investigations, and medication suggestions</p>
              </div>
              <Button
                size="sm"
                className="bg-violet-600 hover:bg-violet-700 text-white gap-1.5 mt-1"
                onClick={onFetch}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Analyse with Gemini AI
              </Button>
            </div>
          )}

          {/* Results */}
          {!loading && !error && suggestions && (
            <div>
              <div className={`mx-4 mt-3 rounded-md border px-3 py-2 text-xs ${statusClass}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="border-current bg-transparent text-[10px] font-bold">{reviewLabel}</Badge>
                  <span>AI content may be used only after clinician approval with an accepted disposition.</span>
                </div>
                <p className="mt-1 text-[10px] opacity-85">{metadata?.provider || 'AI provider'}{metadata?.model ? ` · ${metadata.model}` : ''}{metadata?.createdAt ? ` · Generated ${new Date(metadata.createdAt).toLocaleString()}` : ''}{metadata?.id != null ? ` · Suggestion #${metadata.id}` : ''}</p>
                {(isApproved || isRejected) && <p className="mt-1 text-[10px]">{isApproved ? 'Approved' : 'Rejected'} by {metadata?.reviewer || metadata?.reviewerName || 'clinician'}{metadata?.reviewedAt ? ` on ${new Date(metadata.reviewedAt).toLocaleString()}` : ''}{metadata?.disposition || metadata?.reviewNote ? ` — ${metadata.disposition || metadata.reviewNote}` : ''}</p>}
                {!isApproved && !isRejected && onReview && (
                  <div className="mt-2 space-y-2">
                    <Textarea value={reviewRationale} onChange={(event) => setReviewRationale(event.target.value)} placeholder="Required clinician rationale for approval or rejection" className="min-h-16 bg-white text-xs" aria-label="Clinician review rationale" />
                    <div className="flex gap-2">
                      <Button size="sm" className="h-7 bg-green-700 text-xs hover:bg-green-800" disabled={!reviewRationale.trim() || reviewing} onClick={() => handleReview('approved')}>{reviewing ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Check className="mr-1 h-3 w-3" />} Approve draft</Button>
                      <Button size="sm" variant="outline" className="h-7 border-red-300 text-xs text-red-700 hover:bg-red-50" disabled={!reviewRationale.trim() || reviewing} onClick={() => handleReview('rejected')}>Reject draft</Button>
                    </div>
                  </div>
                )}
                {(metadata?.rawContent || metadata?.rawOutput) && <div className="mt-2"><button className="text-[10px] font-medium underline" onClick={() => setShowRawContent(value => !value)}>{showRawContent ? 'Hide' : 'Show'} preserved raw AI response</button>{showRawContent && <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded border bg-white/70 p-2 text-[10px]">{metadata.rawContent || metadata.rawOutput}</pre>}</div>}
              </div>
              {/* Clinical Impression */}
              <div className="px-4 pt-3 pb-2 border-b border-violet-100">
                <p className="text-xs font-semibold uppercase tracking-wider text-violet-600 mb-1.5 flex items-center gap-1">
                  <Activity className="h-3.5 w-3.5" /> Clinical Impression
                </p>
                <p className="text-sm text-violet-900 leading-relaxed">{suggestions.clinicalImpression}</p>

                {/* Red Flags */}
                {suggestions.redFlags && suggestions.redFlags.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {suggestions.redFlags.map((flag, i) => (
                      <span key={i} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200 font-medium">
                        <ShieldAlert className="h-3 w-3" /> {flag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Tabs */}
              <div className="flex border-b border-violet-100 px-4 gap-0">
                {filteredTabs.map(tab => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-1.5 text-xs font-medium px-3 py-2.5 border-b-2 transition-colors ${
                      activeTab === tab.id
                        ? 'border-violet-600 text-violet-700'
                        : 'border-transparent text-muted-foreground hover:text-violet-600'
                    }`}
                  >
                    {tab.icon} {tab.label}
                    {tab.id === 'diagnoses' && (
                      <span className="ml-0.5 text-[10px] bg-violet-100 text-violet-700 rounded-full px-1.5 py-0">
                        {suggestions.differentialDiagnoses.length}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* Tab content */}
              <div className="p-4 space-y-3 max-h-[420px] overflow-y-auto">

                {/* ── Diagnoses Tab ── */}
                {activeTab === 'diagnoses' && (
                  <div className="space-y-2.5">
                    {suggestions.differentialDiagnoses.map((dx, i) => {
                      const alreadySelected = selectedIcdCodes.includes(dx.icdCode);
                      return (
                        <div key={i} className={`rounded-lg border p-3 transition-all ${alreadySelected ? 'border-green-300 bg-green-50/60' : 'border-violet-100 bg-white hover:border-violet-300'}`}>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <UrgencyDot urgency={dx.urgency} />
                                <span className="text-[10px] font-mono text-muted-foreground">{dx.icdCode}</span>
                                <ConfidenceBadge confidence={dx.confidence} />
                                {dx.urgency !== 'routine' && (
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${dx.urgency === 'emergency' ? 'bg-red-100 text-red-700' : 'bg-orange-100 text-orange-700'}`}>
                                    {dx.urgency.toUpperCase()}
                                  </span>
                                )}
                              </div>
                              <p className="font-semibold text-sm text-gray-900 mt-1">{dx.name}</p>
                              <p className="text-xs text-muted-foreground mt-0.5">{dx.nameBn}</p>
                              <p className="text-xs text-slate-600 mt-1.5 italic leading-relaxed">{dx.rationale}</p>
                              {dx.keyFeatures?.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {dx.keyFeatures.map((f, j) => (
                                    <span key={j} className="text-[10px] bg-violet-50 text-violet-700 px-1.5 py-0.5 rounded border border-violet-100">{f}</span>
                                  ))}
                                </div>
                              )}
                            </div>
                            {onAddDiagnosis && (
                              <Button
                                size="sm"
                                variant={alreadySelected ? 'outline' : 'default'}
                                className={`h-7 text-xs shrink-0 gap-1 ${alreadySelected ? 'border-green-300 text-green-700' : 'bg-violet-600 hover:bg-violet-700 text-white'}`}
                                disabled={!alreadySelected && !canTakeAction}
                                title={!canTakeAction ? 'Approve and accept this AI draft before adding a diagnosis.' : undefined}
                                onClick={() => !alreadySelected && canTakeAction && onAddDiagnosis(dx.icdCode, dx.name)}
                              >
                                {alreadySelected ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                                {alreadySelected ? 'Added' : canTakeAction ? 'Add' : 'Approve & accept to add'}
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* ── Investigations Tab ── */}
                {activeTab === 'tests' && (
                  <div className="space-y-2">
                    {['urgent', 'routine', 'optional'].map(priority => {
                      const group = suggestions.investigations.filter(i => i.priority === priority);
                      if (!group.length) return null;
                      const colors: Record<string, string> = {
                        urgent: 'text-red-700 bg-red-100 border-red-200',
                        routine: 'text-blue-700 bg-blue-50 border-blue-200',
                        optional: 'text-slate-600 bg-slate-50 border-slate-200',
                      };
                      return (
                        <div key={priority}>
                          <p className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border inline-block mb-2 ${colors[priority]}`}>
                            {priority}
                          </p>
                          <div className="space-y-1.5">
                            {group.map((inv, j) => (
                              <div key={j} className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-100 bg-white">
                                <FlaskConical className="h-3.5 w-3.5 text-violet-400 shrink-0 mt-0.5" />
                                <div className="min-w-0">
                                  <p className="text-sm font-medium">{inv.test}</p>
                                  <p className="text-xs text-muted-foreground mt-0.5">{inv.rationale}</p>
                                  <span className="text-[10px] text-violet-600 capitalize">{inv.category}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* ── Medications Tab ── */}
                {activeTab === 'meds' && (
                  <div className="space-y-3">
                    {suggestions.medications.map((med, i) => (
                      <div key={i} className="p-3 rounded-lg border border-slate-100 bg-white space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-sm text-gray-900 flex items-center gap-1.5">
                              <Pill className="h-3.5 w-3.5 text-violet-500" />
                              {med.drug}
                            </p>
                            <p className="text-xs text-muted-foreground">{med.brandExamples}</p>
                          </div>
                          <Badge variant="outline" className="text-[10px] capitalize shrink-0">{med.route}</Badge>
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
                          <div><span className="text-muted-foreground">Dose: </span><span className="font-medium">{med.dose}</span></div>
                          <div><span className="text-muted-foreground">Duration: </span><span className="font-medium">{med.duration}</span></div>
                          <div className="col-span-2"><span className="text-muted-foreground">For: </span><span>{med.indication}</span></div>
                        </div>
                        {med.precautions && (
                          <p className="text-[11px] flex items-start gap-1 text-amber-700 bg-amber-50 rounded px-2 py-1 border border-amber-100">
                            <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" /> {med.precautions}
                          </p>
                        )}
                        {med.monitoring && (
                          <p className="text-[11px] text-blue-700"><span className="font-medium">Monitor: </span>{med.monitoring}</p>
                        )}
                      </div>
                    ))}

                    {suggestions.nonPharmacological && suggestions.nonPharmacological.length > 0 && (
                      <div className="p-3 rounded-lg border border-green-100 bg-green-50/50">
                        <p className="text-xs font-semibold text-green-700 mb-1.5">Non-Pharmacological</p>
                        <ul className="space-y-1">
                          {suggestions.nonPharmacological.map((item, i) => (
                            <li key={i} className="text-xs text-green-800 flex items-start gap-1.5">
                              <span className="text-green-500 mt-0.5">•</span> {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* ── E-Prescription Tab ── */}
                {activeTab === 'rx' && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-lg border border-slate-200 bg-white">
                      <pre className="text-xs text-slate-700 whitespace-pre-wrap font-mono leading-relaxed">
                        {suggestions.eprescriptionTemplate}
                      </pre>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" disabled={!canTakeAction} title={!canTakeAction ? 'Approve and accept this AI draft before copying it.' : undefined} className="flex-1 gap-1.5 h-8 text-xs" onClick={handleCopyRx}>
                        {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
                        {copied ? 'Copied!' : canTakeAction ? 'Copy approved plan' : 'Approve & accept to copy'}
                      </Button>
                      {onAdoptTreatment && (
                        <Button size="sm" disabled={!canTakeAction} title={!canTakeAction ? 'Approve and accept this AI draft before adopting it.' : undefined} className="flex-1 gap-1.5 h-8 text-xs bg-violet-600 hover:bg-violet-700 text-white" onClick={handleAdopt}>
                          {adoptedRx ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                          {adoptedRx ? 'Adopted ✓' : canTakeAction ? 'Use as Treatment Plan' : 'Approve & accept to use'}
                        </Button>
                      )}
                    </div>
                    {suggestions.followUpRecommendation && (
                      <div className="p-2.5 rounded-lg border border-blue-100 bg-blue-50 text-xs text-blue-800">
                        <span className="font-semibold">Follow-up: </span>{suggestions.followUpRecommendation}
                      </div>
                    )}
                    {suggestions.referrals && (
                      <div className="p-2.5 rounded-lg border border-purple-100 bg-purple-50 text-xs text-purple-800">
                        <span className="font-semibold">Referrals: </span>{suggestions.referrals}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
