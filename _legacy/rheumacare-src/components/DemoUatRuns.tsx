import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { getListDemoSpecialtyUatRunsQueryKey, useListDemoSpecialtyUatRuns, useSubmitDemoSpecialtyUatRun, type DemoSpecialtyUatRunInput } from "@workspace/api-client-react";
import { AlertCircle, ClipboardCheck, LockKeyhole, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";

export type UatDepartment = "cardiology" | "neurology" | "endocrinology";
export const DEMO_WARNING = "DEMO / UAT REVIEW — This reviewer, evidence, and UAT run are synthetic. Nothing completed here constitutes clinical approval, patient-care authorization, or research authorization.";

export function DemoBanner() {
  return <div role="alert" data-testid="banner-demo-uat" className="rounded-xl border-2 border-amber-400 bg-[#fff0d0] px-5 py-4 text-sm font-bold leading-relaxed text-amber-950">{DEMO_WARNING}</div>;
}

type Fields = { scenarioId: string; syntheticReference: string; actualResult: DemoSpecialtyUatRunInput["actualResult"]; evidenceReference: string; decisionId: string; requirementId: string; observedResult: string; evidenceSource: "" | NonNullable<DemoSpecialtyUatRunInput["evidenceSource"]> };

export function DemoUatRuns({ department, canRecord = false, decisionId, requirementIds = [] }: { department: UatDepartment; canRecord?: boolean; decisionId?: string; requirementIds?: string[] }) {
  const client = useQueryClient();
  const query = useListDemoSpecialtyUatRuns(department, { query: { queryKey: getListDemoSpecialtyUatRunsQueryKey(department), staleTime: 15_000, refetchOnMount: "always" } });
  const submit = useSubmitDemoSpecialtyUatRun();
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const form = useForm<Fields>({ defaultValues: { scenarioId: "", syntheticReference: "", actualResult: "matched", evidenceReference: "", decisionId: decisionId ?? "", requirementId: "", observedResult: "", evidenceSource: "" } });
  useEffect(() => { form.reset({ scenarioId: "", syntheticReference: "", actualResult: "matched", evidenceReference: "", decisionId: decisionId ?? "", requirementId: "", observedResult: "", evidenceSource: "" }); setFeedback(null); }, [department, decisionId, form.reset]);
  const scenarioId = form.watch("scenarioId");
  const scenario = query.data?.scenarios.find(item => item.id === scenarioId);
  const onSubmit = (values: Fields) => {
    const current = query.data?.scenarios.find(item => item.id === values.scenarioId);
    if (!current || !values.evidenceSource || !values.observedResult.trim() || values.observedResult.length > 2000 || !/^SYNTHETIC-UAT-[0-9]{4}$/.test(values.syntheticReference) || !/^uat-evidence:\/\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(values.evidenceReference)) return;
    const data: DemoSpecialtyUatRunInput = {
      packVersion: "Draft v0.1", scenarioId: current.id, syntheticReference: values.syntheticReference,
      expectedResult: current.expectedResult, actualResult: values.actualResult, evidenceReference: values.evidenceReference, observedResult: values.observedResult.trim(), evidenceSource: values.evidenceSource,
      ...(values.decisionId.trim() ? { decisionId: values.decisionId.trim() } : {}),
      ...(values.requirementId.trim() ? { requirementId: values.requirementId.trim() } : {}),
    };
    submit.mutate({ department, data }, {
      onSuccess: result => {
        setFeedback({ error: false, text: `Synthetic run ${result.run.runId} recorded. It does not count toward clinical approval.` });
        form.reset({ ...values, syntheticReference: "", evidenceReference: "", observedResult: "", evidenceSource: "" });
        void client.invalidateQueries({ queryKey: getListDemoSpecialtyUatRunsQueryKey(department) });
      },
      onError: error => setFeedback({ error: true, text: error instanceof Error ? error.message : "Run not recorded. Please check the current scenario and retry." }),
    });
  };
  return <section className="overflow-hidden rounded-xl border border-[#d9e2dc] bg-[#fdfdfb] shadow-sm" data-testid={`demo-uat-${department}`}>
    <div className="p-3 pb-0"><DemoBanner /></div>
    <div className="border-b border-[#d9e2dc] bg-[#edf3ee] px-5 py-5 sm:px-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-teal-800">Development / UAT · Draft v0.1</p><h2 className="mt-1 flex items-center gap-2 text-lg font-semibold text-slate-900"><ClipboardCheck className="h-5 w-5" />Synthetic test observations</h2><p className="mt-1 text-xs text-slate-600">Scenario expectations are supplied by the server. Runs are not approval evidence.</p></div>
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold uppercase text-amber-950"><LockKeyhole className="mr-1 inline h-3.5 w-3.5" />Patient care: CLOSED · Research: CLOSED</div>
      </div>
    </div>
    <div className="space-y-5 p-5 sm:p-7">
      {query.isLoading ? <div aria-label="Loading synthetic UAT runs" className="space-y-3"><Skeleton className="h-12 w-full" /><Skeleton className="h-24 w-full" /><Skeleton className="h-12 w-2/3" /></div> :
        query.error ? <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"><AlertCircle className="mb-2 h-5 w-5" />UAT scenarios and runs could not be verified. No result can be assumed.<Button className="ml-3" variant="outline" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>Retry</Button></div> :
        <>
          {canRecord && <Form {...form}><form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 rounded-lg border border-teal-200 bg-[#f4f8f5] p-4 sm:p-5" data-testid="form-demo-uat">
            <h3 className="text-sm font-semibold text-slate-900">Record a synthetic run</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="scenarioId" rules={{ required: "Select a scenario." }} render={({ field }) => <FormItem><FormLabel>Server scenario</FormLabel><FormControl><select {...field} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" data-testid="select-uat-scenario"><option value="">Choose a scenario</option>{query.data?.scenarios.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}</select></FormControl><FormMessage /></FormItem>} />
              <FormField control={form.control} name="actualResult" render={({ field }) => <FormItem><FormLabel>Actual result</FormLabel><FormControl><select {...field} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" data-testid="select-uat-result"><option value="matched">Matched</option><option value="mismatched">Mismatched</option><option value="blocked">Blocked</option></select></FormControl><FormMessage /></FormItem>} />
            </div>
            <div className="rounded-md border border-[#d9e2dc] bg-white/80 px-4 py-3 text-xs text-slate-700"><strong className="block text-slate-900">Expected result · {scenario?.id ?? "Select a scenario"}</strong><p className="mt-1 leading-relaxed">{scenario?.expectedResult ?? "The exact server expectation will appear here."}</p></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="syntheticReference" rules={{ required: "Enter a synthetic reference.", pattern: { value: /^SYNTHETIC-UAT-[0-9]{4}$/, message: "Use SYNTHETIC-UAT- followed by four digits." } }} render={({ field }) => <FormItem><FormLabel>Synthetic reference</FormLabel><FormControl><Input {...field} placeholder="SYNTHETIC-UAT-0001" maxLength={18} data-testid="input-uat-synthetic-reference" /></FormControl><FormMessage /></FormItem>} />
              <FormField control={form.control} name="evidenceReference" rules={{ required: "Enter a safe evidence reference.", maxLength: { value: 160, message: "Maximum 160 characters." }, pattern: { value: /^uat-evidence:\/\/[A-Za-z0-9][A-Za-z0-9._/-]*$/, message: "Use uat-evidence:// followed by a safe ID." } }} render={({ field }) => <FormItem><FormLabel>UAT evidence reference</FormLabel><FormControl><Input {...field} placeholder="uat-evidence://run-0001" maxLength={160} data-testid="input-uat-evidence-reference" /></FormControl><FormMessage /></FormItem>} />
              <FormField control={form.control} name="decisionId" rules={{ maxLength: 40 }} render={({ field }) => <FormItem><FormLabel>Decision ID (optional)</FormLabel><FormControl><Input {...field} maxLength={40} data-testid="input-uat-decision-id" /></FormControl><FormMessage /></FormItem>} />
              <FormField control={form.control} name="requirementId" render={({ field }) => <FormItem><FormLabel>Requirement ID (optional)</FormLabel><FormControl><select {...field} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" data-testid="select-uat-requirement"><option value="">None</option>{requirementIds.map(id => <option key={id} value={id}>{id}</option>)}</select></FormControl><FormMessage /></FormItem>} />
            </div>
            <FormField control={form.control} name="evidenceSource" rules={{ required: "Choose how this was observed." }} render={({ field }) => <FormItem><FormLabel>Evidence source (choose deliberately)</FormLabel><FormControl><select {...field} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm" data-testid="select-uat-evidence-source"><option value="">Choose a source</option><option value="browser_ui">Browser UI</option><option value="automated_http">Automated HTTP</option><option value="mixed">Mixed</option><option value="unspecified">Unspecified</option></select></FormControl><FormMessage /></FormItem>} />
            <FormField control={form.control} name="observedResult" rules={{ required: "Describe what was observed.", maxLength: { value: 2000, message: "Maximum 2,000 characters." }, validate: v => !!v.trim() || "Describe what was observed." }} render={({ field }) => <FormItem><FormLabel>Observed result narrative</FormLabel><FormControl><Textarea {...field} rows={3} maxLength={2000} placeholder="What actually happened (max 2,000 characters)" data-testid="textarea-uat-observed-result" /></FormControl><FormMessage /></FormItem>} />
            <Button size="sm" type="submit" disabled={submit.isPending || !scenario} data-testid="button-submit-uat-run">{submit.isPending ? "Recording…" : "Record synthetic run"}</Button>
          </form></Form>}
          <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold text-slate-900">Recorded runs <span className="font-normal text-slate-500">({query.data?.runs.length ?? 0})</span></h3><Button variant="ghost" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching} data-testid="button-refresh-uat-runs"><RefreshCw className="mr-2 h-3.5 w-3.5" />Refresh</Button></div>
          {query.data?.runs.length ? <ol className="space-y-2">{query.data.runs.map(run => <li key={run.runId} className="rounded-lg border border-[#d9e2dc] bg-[#fafbf9] px-4 py-3 text-xs" data-testid={`uat-run-${run.runId}`}><div className="flex flex-wrap justify-between gap-2"><strong className="text-slate-900">DEMO · {run.scenarioId} · {run.syntheticReference}</strong><span className="font-semibold uppercase text-amber-900">{run.actualResult} / {run.result}</span></div><p className="mt-2 text-slate-700">Expected: {run.expectedResult}</p><p className="mt-1 whitespace-pre-wrap break-words text-slate-700" data-testid={`uat-observed-${run.runId}`}>Observed: {run.observedResult || "Not recorded (legacy)"} · Source: {run.evidenceSource ?? "unspecified"} · Witness: none · Gates closed</p><p className="mt-1 break-all text-slate-600">Evidence: {run.evidenceReference} · {run.packVersion} · {run.environmentScope}</p><p className="mt-1 text-slate-500">{run.decisionId || "No linked decision"}{run.requirementId ? ` · ${run.requirementId}` : ""} · {new Date(run.executedAt).toLocaleString()} · Staff #{run.executedBy} · Does not count toward approval</p></li>)}</ol> : <div className="rounded-lg border border-dashed border-[#c8d9d1] bg-[#f2f7f3] px-5 py-8 text-center text-sm text-slate-600">No synthetic runs recorded for this department. Both release gates remain closed.</div>}
        </>}
      {feedback && <p role={feedback.error ? "alert" : "status"} className={`rounded-md border px-4 py-3 text-sm ${feedback.error ? "border-rose-200 bg-rose-50 text-rose-900" : "border-teal-200 bg-teal-50 text-teal-900"}`}>{feedback.text}</p>}
    </div>
  </section>;
}