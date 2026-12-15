import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetSpecialtyOwnerDecisionRegistryQueryKey,
  getListMySpecialtyOwnerDecisionsQueryKey,
  useGetSpecialtyOwnerDecisionRegistry,
  useAssignSpecialtyDecisionOwner,
  useRecordSpecialtyDecisionStatus,
  useSubmitSpecialtyDecisionEvidenceReference,
  useAddSpecialtyDecisionComment,
  type SpecialtyOwnerDecision,
  type SpecialtyOwnerDecisionRegistry as RegistryData,
  type SpecialtyDecisionStatusInput,
  type User,
} from "@workspace/api-client-react";
import { AlertCircle, ArrowUpRight, ChevronDown, ClipboardList, LockKeyhole, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const departments = ["cardiology", "neurology", "endocrinology"] as const;
type Department = typeof departments[number];
type AssignmentFields = { primary: string; backup: string; from: string; until: string };
type StatusFields = { status: SpecialtyDecisionStatusInput["status"] };
type EvidenceFields = { version: number; reference: string; description: string; evidenceType: "workflow_reference" };
type CommentFields = { comment: string };
const statuses: StatusFields["status"][] = ["PENDING", "UNDER_REVIEW", "MORE_INFORMATION_REQUIRED", "CHANGES_REQUESTED"];
const title = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
const dateLabel = (value?: string | null) => value ? value.slice(0, 10) : "Not set";
const timeLabel = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const startOfDay = (value: string) => `${value}T00:00:00.000Z`;
const endOfDay = (value: string) => `${value}T23:59:59.999Z`;
const errorText = (error: unknown) => error instanceof Error ? error.message : "The request could not be completed. Please try again.";
const isConflict = (error: unknown) => (typeof error === "object" && error !== null && "status" in error && Number(error.status) === 409) || /\b409\b/.test(errorText(error));

function DecisionDetail({ decision, department, packVersion, users, staffUnavailable, onConflict, readOnly }: {
  decision: SpecialtyOwnerDecision; department: Department; packVersion: RegistryData["packVersion"]; users: User[]; staffUnavailable: boolean; readOnly: boolean;
  onConflict: (draft: string) => void;
}) {
  const client = useQueryClient();
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const assignment = useAssignSpecialtyDecisionOwner();
  const status = useRecordSpecialtyDecisionStatus();
  const evidence = useSubmitSpecialtyDecisionEvidenceReference();
  const comment = useAddSpecialtyDecisionComment();
  // The API's assignment is the currently effective version, not necessarily
  // the latest recorded version. Show scheduled versions separately.
  const mostRecentStartedVersion = Math.max(0, ...decision.activityTrail.assignments
    .filter(item => !item.effectiveFrom || new Date(item.effectiveFrom).getTime() <= Date.now())
    .map(item => item.assignmentVersion));
  const scheduled = decision.activityTrail.assignments
    .filter(item => item.assignmentVersion > mostRecentStartedVersion && item.effectiveFrom && new Date(item.effectiveFrom).getTime() > Date.now())
    .sort((a, b) => b.assignmentVersion - a.assignmentVersion)[0];
  const editingAssignment = scheduled ?? decision.assignment;
  const assignmentDefaults: AssignmentFields = {
    primary: String(editingAssignment?.primaryOwnerId ?? ""), backup: String(editingAssignment?.backupOwnerId ?? ""),
    from: editingAssignment?.effectiveFrom?.slice(0, 10) ?? "", until: editingAssignment?.effectiveUntil?.slice(0, 10) ?? "",
  };
  const currentStatus: StatusFields["status"] = statuses.includes(decision.status as StatusFields["status"]) ? decision.status as StatusFields["status"] : "PENDING";
  const nextEvidenceVersion = Math.max(0, ...decision.activityTrail.evidence.map(item => item.evidenceVersion)) + 1;
  const assignForm = useForm<AssignmentFields>({ defaultValues: {
    ...assignmentDefaults,
  } });
  const statusForm = useForm<StatusFields>({ defaultValues: { status: currentStatus } });
  const evidenceForm = useForm<EvidenceFields>({ defaultValues: { version: nextEvidenceVersion, reference: "", description: "", evidenceType: "workflow_reference" } });
  const commentForm = useForm<CommentFields>({ defaultValues: { comment: "" } });
  // Subscribe to dirty fields so keepDirtyValues preserves in-progress edits.
  const assignmentDirty = assignForm.formState.dirtyFields;
  const statusDirty = statusForm.formState.dirtyFields;
  const evidenceDirty = evidenceForm.formState.dirtyFields;
  // A refetch updates untouched fields while react-hook-form retains the
  // visitor's dirty inputs. The dependencies are primitives, not query objects.
  useEffect(() => {
    assignForm.reset({
      primary: assignmentDirty.primary ? assignForm.getValues("primary") : assignmentDefaults.primary,
      backup: assignmentDirty.backup ? assignForm.getValues("backup") : assignmentDefaults.backup,
      from: assignmentDirty.from ? assignForm.getValues("from") : assignmentDefaults.from,
      until: assignmentDirty.until ? assignForm.getValues("until") : assignmentDefaults.until,
    }, { keepDirtyValues: true });
  }, [assignmentDefaults.primary, assignmentDefaults.backup, assignmentDefaults.from, assignmentDefaults.until, assignForm.reset]);
  useEffect(() => {
    statusForm.reset({ status: statusDirty.status ? statusForm.getValues("status") : currentStatus }, { keepDirtyValues: true });
  }, [currentStatus, statusForm.reset]);
  useEffect(() => {
    evidenceForm.reset({
      version: evidenceDirty.version ? evidenceForm.getValues("version") : nextEvidenceVersion,
      reference: evidenceDirty.reference ? evidenceForm.getValues("reference") : "",
      description: evidenceDirty.description ? evidenceForm.getValues("description") : "",
      evidenceType: "workflow_reference",
    }, { keepDirtyValues: true });
  }, [nextEvidenceVersion, evidenceForm.reset]);
  const activeUsers = users.filter(user => user.isActive);
  const userName = (id: number | null | undefined) => id == null ? "Unassigned" : users.find(user => user.id === id)?.name ?? `Staff #${id}`;
  const currentVersion = decision.assignment?.assignmentVersion ?? null;
  const latestVersion = Math.max(0, ...decision.activityTrail.assignments.map(item => item.assignmentVersion));
  const assignmentContext = (version: number | null) => version === null
    ? "Before assignment"
    : `Assignment v${version} · ${version === currentVersion ? "Current" : version < latestVersion ? "Superseded" : "Not currently effective"}`;
  const activity = [
    ...decision.activityTrail.assignments.map(item => ({ key: `assignment-${item.assignmentVersion}`, at: item.assignedAt, actor: item.assignedBy, kind: "Assignment", detail: `${item.isDemo ? "DEMO / UAT · " : ""}${item.environmentScope} · ${assignmentContext(item.assignmentVersion)} · Primary: ${userName(item.primaryOwnerId)} · Backup: ${userName(item.backupOwnerId)} · Effective ${dateLabel(item.effectiveFrom)} to ${dateLabel(item.effectiveUntil)}${item.primaryOwnerId === null ? " · Unassigned" : ""}` })),
    ...decision.activityTrail.events.filter(item => item.eventType === "STATUS" || item.eventType === "OWNER_RESPONSE").map(item => ({ key: `event-${item.id}`, at: item.occurredAt, actor: item.actorId, kind: item.eventType === "OWNER_RESPONSE" ? "Owner response" : "Review status", detail: `${item.status ? title(item.status) : "Not set"} · ${assignmentContext(item.assignmentVersion)}` })),
    ...decision.activityTrail.evidence.map(item => ({ key: `evidence-${item.id}`, at: item.submittedAt, actor: item.actorId, kind: item.isDemo ? "DEMO / UAT evidence reference" : "Evidence reference", detail: `v${item.evidenceVersion} · ${item.packVersion} · ${item.environmentScope} · ${item.evidenceReference} · ${title(item.evidenceType)}: ${item.description} · ${assignmentContext(item.assignmentVersion)}` })),
    ...decision.activityTrail.comments.map(item => ({ key: `comment-${item.id}`, at: item.createdAt, actor: item.actorId, kind: "Comment", detail: `${item.comment} · ${assignmentContext(item.assignmentVersion)}` })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime() || a.key.localeCompare(b.key));
  const saved = (text: string) => {
    void client.invalidateQueries({ queryKey: getGetSpecialtyOwnerDecisionRegistryQueryKey(department) });
    void client.invalidateQueries({ queryKey: getListMySpecialtyOwnerDecisionsQueryKey() });
    setFeedback({ kind: "success", text });
  };
  const failed = (error: unknown) => {
    if (isConflict(error)) {
      setFeedback({ kind: "error", text: "No write was recorded. The assignment or pack changed while you were working. The registry and owner queue are refreshing; check the current version before submitting again. Your unsent form text is preserved." });
      const assignmentValues = assignForm.getValues();
      onConflict([
        `Decision: ${decision.decisionId}`,
        `Assignment draft: primary ${assignmentValues.primary || "unassigned"}, backup ${assignmentValues.backup || "unassigned"}, from ${assignmentValues.from || "not set"}, until ${assignmentValues.until || "not set"}`,
        `Status draft: ${title(statusForm.getValues("status"))}`,
        evidenceForm.getValues("reference") && `Evidence reference: ${evidenceForm.getValues("reference")}`,
        commentForm.getValues("comment") && `Comment: ${commentForm.getValues("comment")}`,
      ].filter(Boolean).join("\n"));
      void client.invalidateQueries({ queryKey: getGetSpecialtyOwnerDecisionRegistryQueryKey(department) });
      void client.invalidateQueries({ queryKey: getListMySpecialtyOwnerDecisionsQueryKey() });
    } else setFeedback({ kind: "error", text: errorText(error) });
  };
  const submitAssignment = (values: AssignmentFields) => {
    if (!values.primary) {
      assignForm.setError("primary", { message: "Choose a primary owner. Use Unassign both to remove owners." });
      return;
    }
    if (values.primary && values.backup && values.primary === values.backup) {
      assignForm.setError("backup", { message: "Choose someone other than the primary owner." });
      return;
    }
    if (values.from && values.until && values.until < values.from) {
      assignForm.setError("until", { message: "End date must not be before the start date." });
      return;
    }
    setFeedback(null);
    assignment.mutate({
      department, decisionId: decision.decisionId,
      data: {
         packVersion, reviewArea: decision.reviewArea,
        primaryOwnerId: values.primary ? Number(values.primary) : null,
        backupOwnerId: values.backup ? Number(values.backup) : null,
        effectiveFrom: values.from ? startOfDay(values.from) : null,
        effectiveUntil: values.until ? endOfDay(values.until) : null,
      },
    }, { onSuccess: () => { assignForm.reset(values); saved("Owner assignment recorded. Release gates remain closed."); }, onError: failed });
  };
  const unassign = () => {
    if (!window.confirm(`Remove the owners for ${decision.reviewArea}? This records a new unassigned version.`)) return;
    setFeedback(null);
    assignment.mutate({
      department, decisionId: decision.decisionId,
       data: { packVersion, reviewArea: decision.reviewArea, primaryOwnerId: null, backupOwnerId: null, effectiveFrom: null, effectiveUntil: null },
    }, { onSuccess: () => { assignForm.reset({ primary: "", backup: "", from: "", until: "" }); saved("Owners unassigned. This decision remains release-blocking."); }, onError: failed });
  };

  return <div className="border-t border-slate-200 bg-[#f7f9f7] px-4 py-5 sm:px-6" data-testid={`decision-detail-${decision.decisionId}`}>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <section className="space-y-4">
        <div>
          <h4 className="text-sm font-semibold text-slate-800">Owner queue</h4>
          <p className="mt-1 text-xs text-slate-500">Assignments are versioned. They coordinate review; they do not authorize clinical use.</p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-600">
          <span>Primary <strong className="text-slate-800">{userName(decision.ownerQueue.primaryOwnerId)}</strong></span>
          <span>Backup <strong className="text-slate-800">{userName(decision.ownerQueue.backupOwnerId)}</strong></span>
           {decision.assignment ? <span>{decision.assignment.isDemo && <strong className="mr-2 rounded bg-amber-200 px-2 py-1 text-amber-950">DEMO / UAT</strong>}Current assignment v{decision.assignment.assignmentVersion} · {decision.assignment.environmentScope} · {dateLabel(decision.assignment.effectiveFrom)} to {dateLabel(decision.assignment.effectiveUntil)}</span> : <strong className="text-amber-800">No currently effective primary owner</strong>}
        </div>
        {scheduled && <p className="rounded-md border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900" data-testid={`scheduled-assignment-${decision.decisionId}`}>Scheduled assignment v{scheduled.assignmentVersion}: {userName(scheduled.primaryOwnerId)} from {dateLabel(scheduled.effectiveFrom)}. It is not currently effective; status review requires an effective primary owner. The fields below show this scheduled version.</p>}
        {staffUnavailable && <p role="alert" className="text-xs text-amber-800">Staff directory unavailable. Owner changes are paused until active staff can be verified.</p>}
        {!staffUnavailable && activeUsers.length === 0 && <p className="text-xs text-amber-800">No active staff available for assignment.</p>}
         {!readOnly && <Form {...assignForm}>
          <form onSubmit={assignForm.handleSubmit(submitAssignment)} className="space-y-3" data-testid={`assignment-form-${decision.decisionId}`}>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["primary", "backup"] as const).map(fieldName => <FormField key={fieldName} control={assignForm.control} name={fieldName} render={({ field }) => <FormItem>
                <FormLabel>{fieldName === "primary" ? "Primary owner" : "Backup owner"}</FormLabel>
                <Select value={field.value || "none"} onValueChange={value => field.onChange(value === "none" ? "" : value)} disabled={staffUnavailable || assignment.isPending}>
                  <FormControl><SelectTrigger data-testid={`${fieldName}-owner-${decision.decisionId}`}><SelectValue placeholder="Unassigned" /></SelectTrigger></FormControl>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {activeUsers.map(user => <SelectItem key={user.id} value={String(user.id)}>{user.name} · {title(user.role)}</SelectItem>)}
                    {field.value && !activeUsers.some(user => String(user.id) === field.value) && <SelectItem value={field.value}>{userName(Number(field.value))} · not active</SelectItem>}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>} />)}
              <FormField control={assignForm.control} name="from" render={({ field }) => <FormItem>
                <FormLabel>Effective from</FormLabel><FormControl><Input type="date" disabled={assignment.isPending} data-testid={`effective-from-${decision.decisionId}`} {...field} /></FormControl><FormMessage />
              </FormItem>} />
              <FormField control={assignForm.control} name="until" render={({ field }) => <FormItem>
                <FormLabel>Effective until</FormLabel><FormControl><Input type="date" disabled={assignment.isPending} data-testid={`effective-until-${decision.decisionId}`} {...field} /></FormControl><FormMessage />
              </FormItem>} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" type="submit" disabled={assignment.isPending || staffUnavailable || !activeUsers.length || !assignForm.watch("primary")} data-testid={`save-assignment-${decision.decisionId}`}>
                {assignment.isPending ? "Saving…" : editingAssignment ? "Save reassignment" : "Assign owners"}
              </Button>
              {(decision.ownerQueue.primaryOwnerId != null || decision.ownerQueue.backupOwnerId != null || scheduled) && <Button size="sm" type="button" variant="outline" onClick={unassign} disabled={assignment.isPending} data-testid={`unassign-${decision.decisionId}`}>Unassign both</Button>}
            </div>
          </form>
         </Form>}
      </section>
      <section className="space-y-4 lg:border-l lg:border-slate-200 lg:pl-5">
        <div><h4 className="text-sm font-semibold text-slate-800">Review status</h4><p className="mt-1 text-xs text-slate-500">{decision.assignment?.primaryOwnerId ? "Only non-approval states are available." : "A currently effective primary owner is required before status can be recorded. A future assignment does not count."}</p></div>
         {!readOnly && <Form {...statusForm}><form onSubmit={statusForm.handleSubmit(values => {
          setFeedback(null);
           if (!decision.assignment?.primaryOwnerId) return;
           status.mutate({ department, decisionId: decision.decisionId, data: { status: values.status, expectedPackVersion: packVersion, expectedAssignmentVersion: decision.assignment.assignmentVersion } }, {
            onSuccess: () => { statusForm.reset(values); saved("Review status recorded. Requirements remain pending."); },
            onError: failed,
          });
        })} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <FormField control={statusForm.control} name="status" render={({ field }) => <FormItem className="min-w-0 flex-1">
            <FormLabel>Set review status</FormLabel>
            <Select value={field.value} onValueChange={field.onChange} disabled={!decision.assignment?.primaryOwnerId || status.isPending}>
              <FormControl><SelectTrigger data-testid={`review-status-${decision.decisionId}`}><SelectValue /></SelectTrigger></FormControl>
              <SelectContent>{statuses.map(value => <SelectItem key={value} value={value}>{title(value)}</SelectItem>)}</SelectContent>
            </Select><FormMessage />
          </FormItem>} />
          <Button type="submit" size="sm" variant="outline" disabled={status.isPending || !decision.assignment?.primaryOwnerId || statusForm.watch("status") === decision.status} data-testid={`save-status-${decision.decisionId}`}>{status.isPending ? "Recording…" : "Record status"}</Button>
         </form></Form>}
        <div className="border-t border-slate-200 pt-4">
          <h4 className="text-sm font-semibold text-slate-800">Evidence references <span className="font-normal text-slate-500">({decision.evidenceCount})</span></h4>
          {decision.evidence.length ? <ul className="mt-2 space-y-2 text-xs">
            {decision.evidence.map(item => <li key={item.id} className="flex flex-wrap justify-between gap-1 rounded-md border border-slate-200 bg-white/70 px-3 py-2">
               <span className="min-w-0 break-all text-slate-700"><strong className="mr-2 text-slate-900">v{item.evidenceVersion}{item.isDemo ? " · DEMO / UAT" : ""}</strong>{item.evidenceReference} · {item.packVersion} · {item.environmentScope}<span className="block font-normal text-slate-600" data-testid={`evidence-description-${item.id}`}>{title(item.evidenceType)}: {item.description}</span><span className="block text-[11px] text-slate-500">Decision {item.decisionId} · Assignment {item.assignmentVersion != null ? `v${item.assignmentVersion}` : "none"}</span></span>
              <span className="text-slate-500">{timeLabel(item.submittedAt)} · {userName(item.actorId)}</span>
            </li>)}
          </ul> : <p className="mt-2 text-xs text-slate-500">No references submitted yet.</p>}
           {!readOnly && <Form {...evidenceForm}><form onSubmit={evidenceForm.handleSubmit(values => {
            setFeedback(null);
             evidence.mutate({ department, decisionId: decision.decisionId, data: { evidenceVersion: Number(values.version), evidenceReference: values.reference.trim(), evidenceType: values.evidenceType, description: values.description.trim(), expectedPackVersion: packVersion, expectedAssignmentVersion: decision.assignment?.assignmentVersion ?? null } }, {
               onSuccess: () => { evidenceForm.reset({ version: values.version, reference: "", description: "", evidenceType: "workflow_reference" }); saved("Evidence reference submitted for review. It is not an approval."); },
              onError: failed,
            });
          })} className="mt-3 grid gap-2 sm:grid-cols-[7rem_1fr_auto] sm:items-start">
            <FormField control={evidenceForm.control} name="version" rules={{ required: "Version is required.", min: { value: 1, message: "Start with version 1." }, validate: value => Number.isInteger(value) || "Use a whole-number version." }} render={({ field }) => <FormItem>
              <FormLabel>Version</FormLabel><FormControl><Input type="number" min={1} step={1} disabled={evidence.isPending} data-testid={`evidence-version-${decision.decisionId}`} {...field} onChange={event => field.onChange(event.target.valueAsNumber)} /></FormControl><FormMessage />
            </FormItem>} />
            <FormField control={evidenceForm.control} name="reference" rules={{ required: "Enter a reference.", maxLength: { value: 2000, message: "Maximum 2,000 characters." }, validate: value => !!value.trim() || "Enter a reference." }} render={({ field }) => <FormItem>
              <FormLabel>Controlled reference</FormLabel><FormControl><Input placeholder="Document ID or controlled link" maxLength={2000} disabled={evidence.isPending} data-testid={`evidence-reference-${decision.decisionId}`} {...field} /></FormControl><FormDescription>Reference only; no clinical approval is recorded here.</FormDescription><FormMessage />
            </FormItem>} />
            <FormField control={evidenceForm.control} name="evidenceType" render={({ field }) => <FormItem><FormLabel>Evidence type</FormLabel><FormControl><select {...field} disabled={evidence.isPending} data-testid={`select-evidence-type-${decision.decisionId}`} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"><option value="workflow_reference">Workflow reference</option></select></FormControl><FormMessage /></FormItem>} />
            <FormField control={evidenceForm.control} name="description" rules={{ required: "Enter a description.", maxLength: { value: 1000, message: "Maximum 1,000 characters." }, validate: value => !!value.trim() || "Enter a description." }} render={({ field }) => <FormItem className="sm:col-span-3"><FormLabel>Evidence description</FormLabel><FormControl><Textarea rows={2} maxLength={1000} disabled={evidence.isPending} data-testid={`input-evidence-description-${decision.decisionId}`} {...field} /></FormControl><FormMessage /></FormItem>} />
            <Button size="sm" className="sm:mt-8" type="submit" disabled={evidence.isPending} data-testid={`submit-evidence-${decision.decisionId}`}>{evidence.isPending ? "Submitting…" : "Add reference"}</Button>
           </form></Form>}
        </div>
        <div className="border-t border-slate-200 pt-4">
          <h4 className="text-sm font-semibold text-slate-800">Review comments <span className="font-normal text-slate-500">({decision.commentsCount})</span></h4>
          <p className="mt-1 text-xs text-slate-500">Comments are recorded in the decision log and shown in the activity history below.</p>
           {!readOnly && <Form {...commentForm}><form onSubmit={commentForm.handleSubmit(values => {
            setFeedback(null);
             comment.mutate({ department, decisionId: decision.decisionId, data: { comment: values.comment.trim(), expectedPackVersion: packVersion, expectedAssignmentVersion: decision.assignment?.assignmentVersion ?? null } }, {
              onSuccess: () => { commentForm.reset(); saved("Comment added to the decision log."); },
              onError: failed,
            });
          })} className="mt-3 space-y-2">
            <FormField control={commentForm.control} name="comment" rules={{ required: "Write a comment.", maxLength: { value: 5000, message: "Maximum 5,000 characters." }, validate: value => !!value.trim() || "Write a comment." }} render={({ field }) => <FormItem>
              <FormLabel>New comment</FormLabel><FormControl><Textarea rows={2} maxLength={5000} placeholder="Record a review note…" data-testid={`comment-${decision.decisionId}`} {...field} /></FormControl><FormMessage />
            </FormItem>} />
            <Button size="sm" type="submit" variant="outline" disabled={comment.isPending} data-testid={`submit-comment-${decision.decisionId}`}>{comment.isPending ? "Recording…" : "Add comment"}</Button>
           </form></Form>}
        </div>
      </section>
    </div>
    <section className="mt-6 rounded-lg border border-amber-300 bg-[#fff8e8] p-4" aria-label="Owner acceptance" data-testid={`owner-acceptance-${decision.decisionId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold text-slate-800">Current owner acceptance</h4>{(decision.ownerAcceptance.isDemo || decision.assignment?.isDemo) && <strong className="rounded bg-amber-200 px-2 py-1 text-[11px] text-amber-950">DEMO / DEVELOPMENT RECORD</strong>}</div>
      <p className="mt-1 text-xs text-slate-600">{decision.ownerAcceptance.assignmentVersion != null ? `Assignment v${decision.ownerAcceptance.assignmentVersion}` : "No assignment"} · {decision.ownerAcceptance.packVersion} · {decision.ownerAcceptance.environmentScope}. Acceptance is responsibility only, not approval.</p>
      <ul className="mt-2 grid gap-2 text-xs sm:grid-cols-2">{[decision.ownerAcceptance.primary, decision.ownerAcceptance.backup].map(item => <li key={item.ownerRole} className="rounded-md border border-amber-200 bg-white px-3 py-2" data-testid={`acceptance-${item.ownerRole.toLowerCase()}-${decision.decisionId}`}><strong>{title(item.ownerRole)}</strong> · {item.ownerId != null ? userName(item.ownerId) : "Unassigned"} · {title(item.response)}{item.respondedAt ? ` · ${timeLabel(item.respondedAt)}` : ""}</li>)}</ul>
      <h5 className="mt-4 text-xs font-semibold text-slate-800">Response history ({decision.activityTrail.ownerResponses.length})</h5>
      {decision.activityTrail.ownerResponses.length ? <ol className="mt-2 space-y-1 text-xs text-slate-700">{decision.activityTrail.ownerResponses.map(item => <li key={item.id} data-testid={`owner-response-${item.id}`}>{title(item.ownerRole)} {userName(item.ownerId)} {title(item.response)} · {assignmentContext(item.assignmentVersion)} · {timeLabel(item.respondedAt)}</li>)}</ol> : <p className="mt-1 text-xs text-slate-500">No owner responses recorded.</p>}
    </section>
    <section className="mt-6 border-t border-slate-200 pt-5" aria-label={`Activity history for ${decision.reviewArea}`} data-testid={`activity-history-${decision.decisionId}`}>
      <div className="flex items-baseline justify-between gap-3"><h4 className="text-sm font-semibold text-slate-800">Activity history</h4><span className="text-xs text-slate-500">{activity.length} records · oldest first</span></div>
      {activity.length ? <ol className="mt-4 space-y-0 border-l border-slate-300 pl-4">
        {activity.map(item => <li key={item.key} className="relative border-b border-slate-200 py-3 last:border-0">
          <span aria-hidden="true" className="absolute -left-[21px] top-4 h-2.5 w-2.5 rounded-full border-2 border-[#f7f9f7] bg-teal-700" />
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="text-xs font-semibold text-slate-800">{item.kind}</span>
            <time dateTime={item.at} className="text-[11px] text-slate-500">{timeLabel(item.at)} · {userName(item.actor)}</time>
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-700">{item.detail}</p>
        </li>)}
      </ol> : <p className="mt-3 text-xs text-slate-500">No recorded activity yet. This decision remains pending.</p>}
    </section>
    {feedback && <div role={feedback.kind === "error" ? "alert" : "status"} className={`mt-5 rounded-md border px-4 py-3 text-sm ${feedback.kind === "error" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-teal-200 bg-teal-50 text-teal-900"}`}>{feedback.text}</div>}
  </div>;
}

export function SpecialtyOwnerDecisionRegistry({ users, staffUnavailable = false, readOnly = false }: { users: User[]; staffUnavailable?: boolean; readOnly?: boolean }) {
  const [department, setDepartment] = useState<Department>("cardiology");
  const [openDecision, setOpenDecision] = useState<string | null>(null);
  const [conflictDraft, setConflictDraft] = useState<string | null>(null);
  const registry = useGetSpecialtyOwnerDecisionRegistry(department, {
    query: { queryKey: getGetSpecialtyOwnerDecisionRegistryQueryKey(department), staleTime: 15_000, refetchOnMount: "always" },
  });
  const data = registry.data;
  const isDenied = registry.error && /\b(401|403|unauthori[sz]ed|forbidden|access denied)\b/i.test(errorText(registry.error));
  const changeDepartment = (next: Department) => { setDepartment(next); setOpenDecision(null); };

  return <Card className="overflow-hidden border-slate-200/90 shadow-sm" data-testid="owner-decision-registry">
    <div className="border-b border-slate-200 bg-[#eaf0ed] px-5 py-6 sm:px-7">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <div className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-teal-800"><ClipboardList className="h-4 w-4" /> Specialty governance / Draft v0.1</div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">Owner Decision Registry</h2>
           <p className="mt-2 text-sm leading-relaxed text-slate-600">{readOnly ? "Read-only administrator view of assignments, non-approval reviews, and evidence for proposed specialties." : "Coordinate owners, non-approval reviews, and references for proposed specialties."} Every requirement is pending. Nothing here opens patient care or research.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:w-auto">
          <div className="rounded-lg border border-slate-200 bg-white/75 px-4 py-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Patient care</span>
            <span className="mt-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-800"><LockKeyhole className="h-3.5 w-3.5" /> {data?.release.patientCareRelease ?? "Closed"}</span>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white/75 px-4 py-3">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">Research</span>
            <span className="mt-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-800"><LockKeyhole className="h-3.5 w-3.5" /> {data?.release.researchRelease ?? "Closed"}</span>
          </div>
        </div>
      </div>
    </div>
    <CardContent className="px-0 pb-0 pt-0">
      {conflictDraft && <div role="alert" className="border-b border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-900 sm:px-7" data-testid="status-registry-conflict">
        <div className="flex items-start justify-between gap-3"><div><strong>No write was recorded.</strong> The assignment or pack changed. The registry and owner queue are refreshing. Check the current version before submitting again; nothing was retried.</div><button type="button" className="shrink-0 text-xs font-semibold underline" onClick={() => setConflictDraft(null)} data-testid="button-dismiss-registry-conflict">Dismiss</button></div>
        <pre className="mt-3 whitespace-pre-wrap break-words rounded-md border border-rose-200 bg-[#fffafa] p-3 font-sans text-xs" data-testid="text-preserved-registry-draft">{conflictDraft}</pre>
      </div>}
      <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1" role="group" aria-label="Specialty">
          {departments.map(code => <button key={code} type="button" onClick={() => changeDepartment(code)} aria-pressed={department === code} data-testid={`registry-department-${code}`} className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 ${department === code ? "bg-white text-teal-900 shadow-sm" : "text-slate-600 hover:bg-white/60"}`}>{title(code)}</button>)}
        </div>
        <Button variant="ghost" size="sm" onClick={() => registry.refetch()} disabled={registry.isFetching} data-testid="registry-refresh" aria-label={`Refresh ${department} owner decisions`}><RefreshCw className={`mr-2 h-3.5 w-3.5 ${registry.isFetching ? "animate-spin" : ""}`} /> Refresh registry</Button>
      </div>
      {registry.isLoading ? <div className="space-y-3 px-5 py-6 sm:px-7" aria-label="Loading owner decisions" data-testid="registry-loading"><Skeleton className="h-5 w-48" /><Skeleton className="h-20 w-full" /><Skeleton className="h-20 w-full" /><Skeleton className="h-20 w-4/5" /></div> :
        registry.error ? <div className="p-5 sm:p-7"><Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>{isDenied ? "Registry access denied" : "Registry could not be loaded"}</AlertTitle><AlertDescription className="mt-2 space-y-3"><p>{isDenied ? "Your account does not have access to this specialty registry. Release access remains closed." : "The pending decisions could not be verified. Do not infer that any requirement is complete."}</p><Button size="sm" variant="outline" onClick={() => registry.refetch()} data-testid="registry-retry">Try again</Button></AlertDescription></Alert></div> :
        data ? <>
          <div className="border-b border-slate-200 px-5 py-4 sm:px-7">
            <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold text-slate-900">{title(data.department)} decision queue</h3><Badge variant="outline" className="border-teal-200 bg-teal-50 text-teal-800">{data.packVersion}</Badge><span className="text-xs text-slate-500">{data.decisions.length} decisions</span></div>
            <p className="mt-1 text-xs text-slate-500">Assignment and review activity are not release authorization. Select a decision to work its queue.</p>
          </div>
          {data.decisions.length ? <div className="divide-y divide-slate-200">
            {data.decisions.map((decision, index) => <div key={decision.decisionId} data-testid={`decision-${decision.decisionId}`}>
              <button type="button" aria-expanded={openDecision === decision.decisionId} onClick={() => setOpenDecision(openDecision === decision.decisionId ? null : decision.decisionId)} data-testid={`open-decision-${decision.decisionId}`} className="flex w-full flex-col gap-3 px-5 py-4 text-left transition-colors hover:bg-[#f7f9f7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700 sm:flex-row sm:items-center sm:gap-4 sm:px-7">
                <span className="w-7 shrink-0 text-xs font-semibold tabular-nums text-slate-400">{String(index + 1).padStart(2, "0")}</span>
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-900">{title(decision.reviewArea)}</span><span className="mt-0.5 block break-all text-xs text-slate-500">{decision.decisionId} · {decision.requirementIds.length ? decision.requirementIds.join(" · ") : "No linked requirements"}</span></span>
                <span className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {decision.assignment?.isDemo && <Badge className="border-amber-300 bg-amber-100 text-amber-950">DEMO / UAT</Badge>}<span className="text-xs text-slate-600">{decision.ownerQueue.primaryOwnerId ? users.find(u => u.id === decision.ownerQueue.primaryOwnerId)?.name ?? `Staff #${decision.ownerQueue.primaryOwnerId}` : "Owner needed"}</span>
                  <Badge variant="outline" className="whitespace-nowrap border-amber-200 bg-amber-50 text-amber-800">{title(decision.status)}</Badge>
                  <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${openDecision === decision.decisionId ? "rotate-180" : ""}`} />
                </span>
              </button>
               {openDecision === decision.decisionId && <DecisionDetail key={`${department}-${decision.decisionId}`} decision={decision} department={department} packVersion={data.packVersion} users={users} staffUnavailable={staffUnavailable} onConflict={setConflictDraft} readOnly={readOnly} />}
            </div>)}
          </div> : <div className="px-7 py-10 text-center"><ClipboardList className="mx-auto h-7 w-7 text-slate-400" /><h4 className="mt-3 text-sm font-semibold text-slate-800">No decisions returned</h4><p className="mt-1 text-xs text-slate-500">There is no decision queue to display for this specialty. Release gates remain closed.</p></div>}
          <div className="bg-[#f8f9f6] px-5 py-6 sm:px-7">
            <div className="mb-4 flex items-start gap-3"><LockKeyhole className="mt-0.5 h-4 w-4 text-teal-800" /><div><h3 className="text-sm font-semibold text-slate-900">Release dependencies</h3><p className="mt-1 text-xs leading-relaxed text-slate-600">All dependencies remain blocked because their linked owner decisions are pending, under review, or need more information. Recorded assignments, evidence, comments, and statuses do not satisfy a release gate.</p></div></div>
            {(["care", "research"] as const).map(track => {
              const dependencies = data.requirementDependencies.filter(item => item.track === track);
              return <section key={track} aria-label={`${track === "care" ? "Patient care" : "Research"} dependencies`} className="mt-4 rounded-lg border border-slate-200 bg-white/75">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">{track === "care" ? "Patient care" : "Research"}</h4><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Closed · {dependencies.length} pending</span></div>
                {dependencies.length ? <ul className="divide-y divide-slate-100">{dependencies.map(item => <li key={item.requirementId} className="grid gap-2 px-4 py-3 text-xs sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]" data-testid={`dependency-${item.requirementId}`}>
                  <span className="font-semibold text-slate-800">{item.requirementId}<span className="ml-2 font-normal text-amber-800">{item.status}</span></span>
                  <span className="text-slate-600"><span className="font-medium text-slate-700">Blocked by:</span> {item.blockedDecisionIds.length ? item.blockedDecisionIds.join(", ") : item.decisionIds.length ? `Linked decisions ${item.decisionIds.join(", ")} remain pending` : "No decision clearance recorded"}</span>
                </li>)}</ul> : <p className="px-4 py-4 text-xs text-slate-500">No dependency details returned. The release gate remains closed.</p>}
              </section>;
            })}
            <p className="mt-4 flex items-center gap-1 text-xs text-slate-500">Governance record only <ArrowUpRight className="h-3 w-3" /> No clinical or research activation is available here.</p>
          </div>
        </> : null}
    </CardContent>
  </Card>;
}