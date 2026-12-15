import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useStaffAccess } from "@/lib/staff-access";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Reviewer = { code: string; name: string; role: string };

export function DemoReviewerSwitcher() {
  const { staff } = useStaffAccess();
  const client = useQueryClient();
  const [error, setError] = useState("");
  const [switching, setSwitching] = useState(false);
  const reviewers = useQuery<{ reviewers: Reviewer[] }>({
    queryKey: ["demo-reviewer-allowlist"],
    queryFn: async () => {
      const response = await fetch("/api/auth/demo-reviewers", { credentials: "include" });
      if (!response.ok) throw new Error(`Unable to load demo reviewers (${response.status})`);
      return response.json();
    },
    enabled: import.meta.env.DEV && !staff.isDemo,
    retry: false,
  });
  if (!import.meta.env.DEV) return null;
  const switchSession = async (code?: string) => {
    setError("");
    setSwitching(true);
    try {
      const response = await fetch(code ? "/api/auth/demo-reviewer-session" : "/api/auth/demo-session", {
        method: "POST", credentials: "include", headers: code ? { "Content-Type": "application/json" } : undefined,
        body: code ? JSON.stringify({ code }) : undefined,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || `Session switch failed (${response.status})`);
      }
      client.clear();
      window.location.assign("/my-clinical-reviews");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Session switch failed.");
      setSwitching(false);
    }
  };
  return <div className="relative">
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" size="sm" disabled={switching} data-testid="button-demo-reviewer-switcher" className="max-w-40 truncate border-amber-300 text-amber-950">{switching ? "Switching…" : staff.isDemo ? "Demo reviewer" : "Dev reviewer switch"}</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Server-authorized development identity</DropdownMenuLabel>
        {staff.isDemo ? <DropdownMenuItem onSelect={() => void switchSession()} data-testid="button-return-dev-clinician">Return to dev clinician</DropdownMenuItem> :
          reviewers.isLoading ? <div className="px-2 py-3 text-xs">Loading allowlist…</div> :
          reviewers.error ? <div className="p-2 text-xs text-rose-800">Unable to load reviewers. <button type="button" className="underline" onClick={() => void reviewers.refetch()}>Retry</button></div> :
          reviewers.data?.reviewers.length ? reviewers.data.reviewers.map(reviewer => <DropdownMenuItem key={reviewer.code} onSelect={() => void switchSession(reviewer.code)} data-testid={`button-switch-reviewer-${reviewer.code}`}>{reviewer.name} · {reviewer.role}</DropdownMenuItem>) :
          <div className="p-2 text-xs">No demo reviewers are available.</div>}
      </DropdownMenuContent>
    </DropdownMenu>
    {error && <p role="alert" className="absolute right-0 top-10 z-50 w-64 rounded border border-rose-300 bg-rose-50 p-2 text-xs text-rose-900">{error}</p>}
  </div>;
}