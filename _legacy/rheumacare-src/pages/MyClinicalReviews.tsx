import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetSpecialtyOwnerDecisionRegistryQueryKey,
  getListMySpecialtyOwnerDecisionsQueryKey,
  useListMySpecialtyOwnerDecisions,
  useRespondToSpecialtyDecisionAssignment,
  useAddSpecialtyDecisionComment,
  useSubmitSpecialtyDecisionEvidenceReference,
  useRecordSpecialtyDecisionStatus,
  type MySpecialtyOwnerDecision,
  type SpecialtyDecisionStatusInput,
} from "@workspace/api-client-react";
import { AlertCircle, ArrowRight, Check, ClipboardList, Clock3, FileText, LockKeyhole, RefreshCw, ShieldAlert } from "lucide-react";
import { MainLayout } from "@/components/layout/MainLayout";
import { OwnerReviewSection } from "@/components/governance/OwnerReviewSection";
import { DemoBanner, DemoUatRuns } from "@/components/DemoUatRuns";
import { useStaffAccess } from "@/lib/staff-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

const statuses: SpecialtyDecisionStatusInput["status"][] = ["PENDING", "UNDER_REVIEW", "MORE_INFORMATION_REQUIRED", "CHANGES_REQUESTED"];
const label = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, character => character.toUpperCase());
const time = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "The request could not be completed. Please try again.";
const isConflict = (error: unknown) => (typeof error === "object" && error !== null && "status" in error && Number(error.status) === 409) || /\b409\b/.test(errorMessage(error));
const isAccessDenied = (error: unknown) => /\b(401|403|unauthori[sz]ed|forbidden|access denied)\b/i.test(errorMessage(error)) ||
  (typeof error === "object" && error !== null && "status" in error && [401, 403].includes(Number(error.status)));
type Notice = { kind: "success" | "error"; text: string; draft?: string };

function ReviewDetail({ decision, onNotice }: { decision: MySpecialtyOwnerDecision; onNotice: (notice: Notice) => void }) {
  const client = useQueryClient();
  const [declineOpen, setDeclineOpen] = useState(false);
  const response = useRespondToSpecialtyDecisionAssignment();
  const comment = useAddSpecialtyDecisionComment();
  const evidence = useSubmitSpecialtyDecisionEvidenceReference();
  const status = useRecordSpecialtyDecisionStatus();
  const accepted = decision.acceptanceState === "ACCEPTED" && decision.status !== "REASSIGNMENT_REQUIRED";
  const awaiting = decision.acceptanceState === "AWAITING_ACCEPTANCE";
  const canRespond = awaiting && decision.status !== "REASSIGNMENT_REQUIRED";
  // The visible evidence is scoped to this assignment; the server's version
  // includes all prior assignment history and is the only safe next value.
  const nextVersion = decision.nextEvidenceVersion;
  const statusForm = useForm<{ status: SpecialtyDecisionStatusInput["status"] }>({
    defaultValues: { status: statuses.includes(decision.status as SpecialtyDecisionStatusInput["status"]) ? decision.status as SpecialtyDecisionStatusInput["status"] : "PENDING" },
  });
  const evidenceForm = useForm<{ reference: string; description: string; evidenceType: "workflow_reference" }>({ defaultValues: { reference: "", description: "", evidenceType: "workflow_reference" } });
  const commentForm = useForm<{ comment: string }>({ defaultValues: { comment: "" } });
  useEffect(() => {
    if (!statusForm.getFieldState("status").isDirty) statusForm.reset({ status: statuses.includes(decision.status as SpecialtyDecisionStatusInput["status"]) ? decision.status as SpecialtyDecisionStatusInput["status"] : "PENDING" });
  }, [decision.status, statusForm.reset]);

  const refresh = () => {
    void client.invalidateQueries({ queryKey: getListMySpecialtyOwnerDecisionsQueryKey() });
    void client.invalidateQueries({ queryKey: getGetSpecialtyOwnerDecisionRegistryQueryKey(decision.department) });
  };
  const failed = (error: unknown) => {
    if (isConflict(error)) {
      const drafts = [evidenceForm.getValues("reference"), commentForm.getValues("comment")].filter(Boolean);
      onNotice({ kind: "error", text: "No write was recorded. Your assignment or pack changed while you were working. The owner queue and registry are refreshing; review the current version before submitting again. Your unsent text is preserved below if this assignment disappears.", draft: drafts.join("\n\n") || undefined });
      refresh();
    } else onNotice({ kind: "error", text: errorMessage(error) });
  };
  const respond = (value: "ACCEPTED" | "DECLINED") => {
    response.mutate({ department: decision.department, decisionId: decision.decisionId, data: { response: value, expectedPackVersion: decision.packVersion, expectedAssignmentVersion: decision.assignment.assignmentVersion } }, {
      onSuccess: () => {
        setDeclineOpen(false);
        onNotice({ kind: "success", text: value === "ACCEPTED"
          ? `Responsibility accepted for ${decision.reviewArea}. Review actions are available after the assignment refreshes.`
          : decision.ownerRole === "PRIMARY"
            ? `Primary responsibility declined for ${decision.reviewArea}. Reassignment is required; no review is authorized.`
            : `Backup responsibility declined for ${decision.reviewArea}. The assignment response has been recorded.` });
        refresh();
      },
      onError: failed,
    });
  };
  const history = [...decision.activityHistory].sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime() || a.id - b.id);

  return (
    <div className="min-w-0" data-testid={`review-detail-${decision.decisionId}`}>
      <div className="border-b border-[#dbe4df] bg-[#f5f8f5] px-5 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.15em] text-teal-800">
          <span>{label(decision.department)}</span><span className="text-slate-400">/</span><span>{decision.packVersion}</span><span className="text-slate-400">/</span><span>{label(decision.reviewArea)}</span>{decision.assignment.isDemo && <span className="rounded bg-amber-200 px-2 py-1 text-amber-950">DEMO · {decision.assignment.environmentScope}</span>}
        </div>
        <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">The review question</p>
            <h2 className="mt-2 text-xl font-semibold leading-snug tracking-tight text-slate-900 sm:text-2xl" data-testid={`text-question-${decision.decisionId}`}>{decision.question}</h2>
            <p className="mt-3 break-all font-mono text-[11px] text-slate-500">{decision.decisionId}</p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900" data-testid={`status-review-${decision.decisionId}`}>
            <Clock3 className="h-3.5 w-3.5" />{label(decision.status)}
          </span>
        </div>
      </div>

      <div className="grid gap-0 xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
        <div className="min-w-0 px-5 py-6 sm:px-8 sm:py-8">
          <section aria-label="Assignment acceptance" className="rounded-xl border border-[#d9e5df] bg-[#eef5f1] p-5">
            <div className="flex items-start gap-3"><div className="rounded-lg bg-teal-900 p-2 text-white"><Check className="h-4 w-4" /></div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-slate-900">Your assignment</h3>
                 <p className="mt-1 text-xs leading-relaxed text-slate-600">{decision.assignment.isDemo ? "DEMO / UAT · " : ""}{label(decision.ownerRole)} owner · Assignment v{decision.assignment.assignmentVersion} · {decision.assignment.effectiveFrom ? `From ${time(decision.assignment.effectiveFrom)}` : "Effective now"}{decision.assignment.effectiveUntil ? ` · Until ${time(decision.assignment.effectiveUntil)}` : ""}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-md border border-teal-200 bg-white px-2.5 py-1.5" data-testid={`status-acceptance-${decision.decisionId}`}>Your response: <strong>{label(decision.acceptanceState)}</strong></span>
              <span className="rounded-md border border-teal-200 bg-white px-2.5 py-1.5">Primary: <strong>{label(decision.ownerAcceptance.primary)}</strong></span>
              <span className="rounded-md border border-teal-200 bg-white px-2.5 py-1.5">Backup: <strong>{label(decision.ownerAcceptance.backup)}</strong></span>
            </div>
             {decision.status === "REASSIGNMENT_REQUIRED" || decision.acceptanceState === "REASSIGNMENT_REQUIRED" || (decision.ownerRole === "PRIMARY" && decision.acceptanceState === "DECLINED")
              ? <p role="status" className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">Reassignment required. A primary owner has declined; review actions are unavailable until a new effective assignment is accepted.</p>
               : !accepted ? <p className="mt-4 text-xs leading-relaxed text-slate-600">{awaiting ? "Assigned · awaiting acceptance. Accept this assignment to enable review actions. Declining records your response and may require reassignment." : "Declined. Review actions are unavailable for this assignment."}</p> : <p className="mt-4 text-xs text-teal-900">Accepted. Review is limited to non-approval actions.</p>}
             {canRespond && <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => respond("ACCEPTED")} disabled={response.isPending} data-testid={`button-accept-${decision.decisionId}`}>{response.isPending ? "Recording…" : "Accept assignment"}</Button>
              <Button size="sm" variant="outline" onClick={() => setDeclineOpen(true)} disabled={response.isPending} data-testid={`button-decline-${decision.decisionId}`}>Decline assignment</Button>
            </div>}
          </section>
          <AlertDialog open={declineOpen} onOpenChange={setDeclineOpen}>
            <AlertDialogContent>
              <AlertDialogHeader><AlertDialogTitle>Decline this assignment?</AlertDialogTitle>
                <AlertDialogDescription>Declining your {decision.ownerRole.toLowerCase()} responsibility for {decision.reviewArea} will be recorded in the activity history. {decision.ownerRole === "PRIMARY" ? "A new primary assignment will be required before review can continue." : "You will not be able to work this review as backup."} This does not authorize care or research.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel disabled={response.isPending} data-testid={`button-cancel-decline-${decision.decisionId}`}>Keep assignment</AlertDialogCancel><AlertDialogAction disabled={response.isPending} onClick={event => { event.preventDefault(); respond("DECLINED"); }} data-testid={`button-confirm-decline-${decision.decisionId}`}>{response.isPending ? "Recording…" : "Confirm decline"}</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <OwnerReviewSection decision={decision} />

          <section className="mt-8">
            <div className="flex items-center gap-2"><FileText className="h-4 w-4 text-teal-800" /><h3 className="text-sm font-semibold text-slate-900">Linked requirements</h3><span className="text-xs text-slate-500">{decision.requirements.length}</span></div>
            {decision.requirements.length ? <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white/80">
              {decision.requirements.map((requirement, index) => <li key={`${requirement.track}-${requirement.id}-${index}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs" data-testid={`requirement-${decision.decisionId}-${index}`}>
                <span className="break-all font-mono font-semibold text-slate-800">{requirement.id}</span><span className="rounded bg-slate-100 px-2 py-1 font-medium uppercase tracking-wider text-slate-600">{requirement.track === "care" ? "Patient care" : "Research"}</span>
              </li>)}
            </ul> : <p className="mt-3 text-xs text-slate-500">No linked requirements returned for this decision.</p>}
          </section>
          <section className="mt-6 rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-3" aria-label="Exceptions and conditions" data-testid={`conditions-${decision.decisionId}`}>
            <h3 className="text-xs font-semibold text-amber-950">Exceptions and conditions</h3>
            <p className="mt-1 text-xs leading-relaxed text-amber-900">No formal conditions are defined for this pending pack. Record proposed exceptions in review comments; comments do not approve or authorize a condition.</p>
          </section>

          <section className="mt-8 border-t border-slate-200 pt-7">
            <h3 className="text-sm font-semibold text-slate-900">Review actions</h3>
            <p className="mt-1 text-xs text-slate-500">These records do not approve a requirement or change release access.</p>
            {!accepted && <p role="status" className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Accept your current assignment before recording a status, reference, or comment.</p>}
            <Form {...statusForm}><form className="mt-5 space-y-2" onSubmit={statusForm.handleSubmit(values => {
              if (!accepted || !statuses.includes(values.status)) return;
               status.mutate({ department: decision.department, decisionId: decision.decisionId, data: { status: values.status, expectedPackVersion: decision.packVersion, expectedAssignmentVersion: decision.assignment.assignmentVersion } }, {
                onSuccess: () => { onNotice({ kind: "success", text: "Review status recorded. Release remains closed." }); refresh(); },
                onError: failed,
              });
            })}>
              <FormField control={statusForm.control} name="status" render={({ field }) => <FormItem>
                <FormLabel>Non-approval status</FormLabel><FormControl><select {...field} disabled={!accepted || status.isPending} data-testid={`select-review-status-${decision.decisionId}`} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground disabled:cursor-not-allowed disabled:opacity-50">{statuses.map(value => <option key={value} value={value}>{label(value)}</option>)}</select></FormControl><FormMessage />
              </FormItem>} />
              <Button size="sm" variant="outline" type="submit" disabled={!accepted || status.isPending || statusForm.watch("status") === decision.status} data-testid={`button-record-status-${decision.decisionId}`}>{status.isPending ? "Recording…" : "Record status"}</Button>
            </form></Form>
          </section>

          <section className="mt-8 border-t border-slate-200 pt-7">
            <h3 className="text-sm font-semibold text-slate-900">Evidence references <span className="font-normal text-slate-500">({decision.evidence.length})</span></h3>
             {decision.evidence.length ? <ul className="mt-3 space-y-2">{decision.evidence.map(item => <li key={item.id} className="rounded-lg border border-slate-200 bg-white/80 px-4 py-3 text-xs" data-testid={`evidence-${item.id}`}><div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-teal-900">Version {item.evidenceVersion} {item.isDemo ? "· DEMO / UAT" : ""}</strong><time dateTime={item.submittedAt} className="text-slate-500">{time(item.submittedAt)} · Staff #{item.actorId}</time></div><p className="mt-2 whitespace-pre-wrap break-words text-slate-700">{item.evidenceReference}</p><p className="mt-1 text-slate-600" data-testid={`evidence-description-${item.id}`}>{label(item.evidenceType)}: {item.description}</p><p className="mt-1 text-[11px] text-slate-500">Decision {item.decisionId} · Assignment {item.assignmentVersion != null ? `v${item.assignmentVersion}` : "none"} · Staff #{item.actorId} · {time(item.submittedAt)}</p><p className="mt-1 text-[11px] font-semibold text-amber-900">{item.packVersion} · {item.environmentScope}</p></li>)}</ul> : <p className="mt-3 text-xs text-slate-500">No evidence references recorded yet.</p>}
            <Form {...evidenceForm}><form className="mt-4 space-y-3" onSubmit={evidenceForm.handleSubmit(values => {
              if (!accepted) return;
               evidence.mutate({ department: decision.department, decisionId: decision.decisionId, data: { evidenceVersion: nextVersion, evidenceReference: values.reference.trim(), evidenceType: values.evidenceType, description: values.description.trim(), expectedPackVersion: decision.packVersion, expectedAssignmentVersion: decision.assignment.assignmentVersion } }, {
                onSuccess: () => { evidenceForm.reset(); onNotice({ kind: "success", text: `Evidence reference v${nextVersion} recorded. It is not approval.` }); refresh(); },
                onError: failed,
              });
            })}>
              <p className="text-xs text-slate-500">Next version: <strong className="text-slate-800">v{nextVersion}</strong> · controlled document ID or link only</p>
              <FormField control={evidenceForm.control} name="reference" rules={{ required: "Enter a reference.", maxLength: { value: 2000, message: "Maximum 2,000 characters." }, validate: value => !!value.trim() || "Enter a reference." }} render={({ field }) => <FormItem><FormLabel>Controlled reference</FormLabel><FormControl><Input {...field} maxLength={2000} placeholder="Document ID or controlled link" disabled={!accepted || evidence.isPending} data-testid={`input-evidence-reference-${decision.decisionId}`} /></FormControl><FormMessage /></FormItem>} />
              <FormField control={evidenceForm.control} name="evidenceType" render={({ field }) => <FormItem><FormLabel>Evidence type</FormLabel><FormControl><select {...field} disabled={!accepted || evidence.isPending} data-testid={`select-evidence-type-${decision.decisionId}`} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"><option value="workflow_reference">Workflow reference</option></select></FormControl><FormMessage /></FormItem>} />
              <FormField control={evidenceForm.control} name="description" rules={{ required: "Enter a description.", maxLength: { value: 1000, message: "Maximum 1,000 characters." }, validate: value => !!value.trim() || "Enter a description." }} render={({ field }) => <FormItem><FormLabel>Evidence description</FormLabel><FormControl><Textarea {...field} rows={2} maxLength={1000} placeholder="What this reference shows (max 1,000)" disabled={!accepted || evidence.isPending} data-testid={`input-evidence-description-${decision.decisionId}`} /></FormControl><FormMessage /></FormItem>} />
              <Button size="sm" type="submit" disabled={!accepted || evidence.isPending} data-testid={`button-submit-evidence-${decision.decisionId}`}>{evidence.isPending ? "Submitting…" : "Add reference"}<ArrowRight className="ml-2 h-3.5 w-3.5" /></Button>
            </form></Form>
          </section>

          <section className="mt-8 border-t border-slate-200 pt-7">
            <h3 className="text-sm font-semibold text-slate-900">Review comments <span className="font-normal text-slate-500">({decision.comments.length})</span></h3>
            {decision.comments.length ? <ul className="mt-3 space-y-2">{decision.comments.map(item => <li key={item.id} className="rounded-lg border border-slate-200 bg-white/80 px-4 py-3 text-xs" data-testid={`comment-${item.id}`}><div className="flex flex-wrap justify-between gap-2 text-slate-500"><span>Staff #{item.actorId}</span><time dateTime={item.createdAt}>{time(item.createdAt)}</time></div><p className="mt-2 whitespace-pre-wrap break-words leading-relaxed text-slate-800">{item.comment}</p></li>)}</ul> : <p className="mt-3 text-xs text-slate-500">No comments recorded yet.</p>}
            <Form {...commentForm}><form className="mt-4 space-y-3" onSubmit={commentForm.handleSubmit(values => {
              if (!accepted) return;
               comment.mutate({ department: decision.department, decisionId: decision.decisionId, data: { comment: values.comment.trim(), expectedPackVersion: decision.packVersion, expectedAssignmentVersion: decision.assignment.assignmentVersion } }, {
                onSuccess: () => { commentForm.reset(); onNotice({ kind: "success", text: "Comment added to the decision log." }); refresh(); },
                onError: failed,
              });
            })}>
              <FormField control={commentForm.control} name="comment" rules={{ required: "Write a comment.", maxLength: { value: 5000, message: "Maximum 5,000 characters." }, validate: value => !!value.trim() || "Write a comment." }} render={({ field }) => <FormItem><FormLabel>New comment</FormLabel><FormControl><Textarea {...field} rows={3} maxLength={5000} placeholder="Record a review note…" disabled={!accepted || comment.isPending} data-testid={`textarea-comment-${decision.decisionId}`} /></FormControl><FormMessage /></FormItem>} />
              <Button size="sm" variant="outline" type="submit" disabled={!accepted || comment.isPending} data-testid={`button-submit-comment-${decision.decisionId}`}>{comment.isPending ? "Recording…" : "Add comment"}</Button>
            </form></Form>
          </section>
        </div>

        <aside className="min-w-0 border-t border-slate-200 bg-[#fafbf9] px-5 py-6 sm:px-8 sm:py-8 xl:border-l xl:border-t-0" aria-label="Activity chronology">
          <div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-teal-800" /><h3 className="text-sm font-semibold text-slate-900">Activity chronology</h3></div>
          <p className="mt-1 text-xs text-slate-500">{history.length} recorded events · oldest first</p>
          {history.length ? <ol className="mt-6 border-l border-[#cbdcd4] pl-5">{history.map(event => <li key={event.id} className="relative border-b border-slate-200 py-4 first:pt-0 last:border-0" data-testid={`activity-${event.id}`}>
            <span className="absolute -left-[25px] top-5 h-2 w-2 rounded-full bg-teal-700 ring-4 ring-[#fafbf9]" aria-hidden="true" />
            <div className="flex flex-wrap items-baseline justify-between gap-1"><strong className="text-xs text-slate-800">{label(event.eventType)}</strong><time className="text-[11px] text-slate-500" dateTime={event.occurredAt}>{time(event.occurredAt)}</time></div>
            <p className="mt-1 text-xs text-slate-600">Staff #{event.actorId}{event.assignmentVersion != null ? ` · Assignment v${event.assignmentVersion}` : ""}</p>
            {event.status && <p className="mt-1 text-xs font-semibold text-slate-700">{label(event.status)}</p>}
            {event.details && <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-600">{event.details}</p>}
          </li>)}</ol> : <p className="mt-5 text-xs text-slate-500">No activity recorded yet.</p>}
          <div className="mt-8 rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-950"><LockKeyhole className="mb-2 h-4 w-4" />History is an audit of review work, not a release or approval record.</div>
        </aside>
      </div>
    </div>
  );
}

export default function MyClinicalReviews() {
  const { staff } = useStaffAccess();
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    setSelected(null);
    setNotice(null);
  }, [staff.id]);
  const reviews = useListMySpecialtyOwnerDecisions({ query: { queryKey: [...getListMySpecialtyOwnerDecisionsQueryKey(), staff.id], staleTime: 15_000, refetchOnMount: "always" } });
  const decisions = reviews.data ?? [];
  const active = decisions.find(item => `${item.department}:${item.decisionId}` === selected) ?? decisions[0];
  const denied = reviews.error && isAccessDenied(reviews.error);

  return <MainLayout><div className="space-y-5 pb-12" data-testid="my-clinical-reviews">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div><div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] text-teal-800"><ClipboardList className="h-4 w-4" /> Clinical governance / Owner workspace</div><h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">My clinical reviews</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">Your currently effective specialty assignments, review records, and response history. Only decisions assigned to you are shown.</p></div>
      <Button variant="outline" size="sm" className="self-start" onClick={() => void reviews.refetch()} disabled={reviews.isFetching} data-testid="button-refresh-my-reviews"><RefreshCw className="mr-2 h-4 w-4" />{reviews.isFetching ? "Refreshing…" : "Refresh reviews"}</Button>
    </header>
    <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-[#fff4df] px-4 py-4 text-amber-950 sm:px-5" role="alert" data-testid="banner-no-authorization"><ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" /><div><strong className="block text-sm font-extrabold uppercase tracking-wide">THIS REVIEW DOES NOT AUTHORIZE PATIENT CARE OR RESEARCH ACCESS.</strong><p className="mt-1 text-xs leading-relaxed">Accepting an assignment, changing a review status, adding evidence, or commenting never opens a release gate.</p></div></div>
     {staff.isDemo && <DemoBanner />}
     {notice && <div role={notice.kind === "error" ? "alert" : "status"} data-testid="status-review-action" className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${notice.kind === "error" ? "border-rose-200 bg-rose-50 text-rose-900" : "border-teal-200 bg-teal-50 text-teal-900"}`}><div><span>{notice.text}</span>{notice.draft && <div className="mt-3"><strong className="text-xs">Unsent reference / comment (copy before leaving)</strong><pre className="mt-1 whitespace-pre-wrap break-words rounded border border-rose-200 bg-[#fffafa] p-3 font-sans text-xs" data-testid="text-preserved-review-draft">{notice.draft}</pre></div>}</div><button type="button" onClick={() => setNotice(null)} className="shrink-0 text-xs font-semibold underline" data-testid="button-dismiss-review-notice">Dismiss</button></div>}
    {reviews.isLoading ? <div className="grid gap-4 lg:grid-cols-[18rem_1fr]" aria-label="Loading your clinical reviews" data-testid="loading-my-reviews"><div className="space-y-3 rounded-xl border border-slate-200 bg-white/70 p-5"><Skeleton className="h-5 w-36" /><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div><div className="space-y-5 rounded-xl border border-slate-200 bg-white/70 p-8"><Skeleton className="h-4 w-40" /><Skeleton className="h-16 w-3/4" /><Skeleton className="h-28 w-full" /></div></div>
      : reviews.error ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-6" role="alert" data-testid="error-my-reviews"><AlertCircle className="h-6 w-6 text-rose-800" /><h2 className="mt-3 font-semibold text-rose-950">{denied ? "Access to reviews denied" : "Unable to load your reviews"}</h2><p className="mt-1 text-sm text-rose-900">{denied ? "Your staff account is not authorized to view this owner workspace. No assignments can be shown." : "The current assignments could not be verified. Please retry; do not assume a review is complete."}</p><Button className="mt-4" variant="outline" size="sm" onClick={() => void reviews.refetch()} disabled={reviews.isFetching} data-testid="button-retry-my-reviews">{reviews.isFetching ? "Retrying…" : "Try again"}</Button></div>
      : decisions.length === 0 ? <div className="rounded-xl border border-dashed border-[#c8d9d1] bg-[#f2f7f3] px-6 py-14 text-center" data-testid="empty-my-reviews"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#e2eee7] text-teal-900"><ClipboardList className="h-6 w-6" /></div><h2 className="mt-4 text-lg font-semibold text-slate-900">No current reviews assigned</h2><p className="mx-auto mt-2 max-w-md text-sm text-slate-600">Only current, effective owner assignments appear here. If you expected a review, ask a specialty administrator to check its assignment.</p></div>
      : <div className="grid overflow-hidden rounded-xl border border-[#d9e2dc] bg-[#fdfdfb] shadow-sm lg:grid-cols-[18rem_minmax(0,1fr)]">
        <nav aria-label="My assigned decisions" className="border-b border-[#d9e2dc] bg-[#f4f7f3] lg:border-b-0 lg:border-r">
          <div className="border-b border-[#d9e2dc] px-5 py-4"><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-teal-800">Assigned to you</p><p className="mt-1 text-xs text-slate-500">{decisions.length} current {decisions.length === 1 ? "decision" : "decisions"}</p></div>
          <div className="flex gap-2 overflow-x-auto p-3 lg:flex-col lg:overflow-visible">
            {decisions.map((item, index) => { const key = `${item.department}:${item.decisionId}`; return <button key={key} type="button" aria-current={active === item ? "true" : undefined} onClick={() => setSelected(key)} data-testid={`button-select-review-${item.decisionId}`} className={`min-w-[14rem] flex-1 rounded-lg border px-4 py-3 text-left transition-colors lg:min-w-0 ${active === item ? "border-teal-300 bg-white shadow-sm" : "border-transparent text-slate-600 hover:border-[#d9e2dc] hover:bg-white/70"}`}>
                <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-teal-800">{String(index + 1).padStart(2, "0")} / {label(item.department)} · {item.packVersion}</span>{item.assignment.isDemo && <span className="mt-2 inline-block rounded bg-amber-200 px-2 py-1 text-[10px] font-bold text-amber-950">DEMO / UAT · {item.assignment.environmentScope}</span>}<span className="mt-2 block text-sm font-semibold leading-snug text-slate-900">{label(item.reviewArea)}</span><span className="mt-2 block text-xs text-slate-600">{label(item.ownerRole)} · {item.acceptanceState === "AWAITING_ACCEPTANCE" ? "Assigned / awaiting acceptance" : label(item.acceptanceState)}</span><span className="mt-2 block text-[11px] font-medium text-amber-800">{label(item.status)}</span>
            </button>; })}
          </div>
        </nav>
         {active ? <ReviewDetail key={`${active.department}:${active.decisionId}`} decision={active} onNotice={setNotice} /> : <div className="flex min-h-64 items-center justify-center p-8 text-center text-sm text-slate-600">This review is no longer in your current assignments. Select another review or refresh the list.</div>}
       </div>}
     {staff.isDemo && active && <DemoUatRuns key={`uat-${active.department}-${active.decisionId}`} department={active.department} canRecord decisionId={active.decisionId} requirementIds={active.requirements.map(item => item.id)} />}
  </div></MainLayout>;
}