import { useState } from "react";
import { Button } from "@/components/ui/button";
import { humanize, type SpecialtyOwnerEligibilityResult, type SpecialtyOwnerNominations } from "./types";

export type StaffOption = { id: number; name: string };
export function NominationPanel({ staff, nominations, eligibility, pending, needsReassignConfirm, error, onNominate, onCheck, onAssign }: {
  staff: StaffOption[]; nominations?: SpecialtyOwnerNominations; eligibility: Record<number, SpecialtyOwnerEligibilityResult>; pending?: boolean;
  needsReassignConfirm?: boolean; error?: string | null;
  onNominate: (v: { ownerId: number; ownerRole: "PRIMARY" | "BACKUP" }) => void;
  onCheck: (ownerId: number) => void; onAssign: (reassignmentConfirmed: boolean) => void;
}) {
  const [owner, setOwner] = useState(""); const [role, setRole] = useState<"PRIMARY" | "BACKUP">("PRIMARY"); const [confirm, setConfirm] = useState(false);
  const current = [nominations?.current.primary, nominations?.current.backup].filter((n): n is NonNullable<typeof n> => !!n);
  const primary = nominations?.current.primary ?? null;
  const confirmed = !!primary && current.every(n => eligibility[n.ownerId]?.eligible === true);
  const ownerOf = (id: number) => staff.find(s => s.id === id)?.name ?? `Staff #${id}`;
  const shownIds = Array.from(new Set([...(owner ? [Number(owner)] : []), ...current.map(n => n.ownerId)])).filter(id => eligibility[id]);
  return <section aria-label="Owner nomination" className="space-y-3 text-sm" data-testid="nomination-panel">
    <p className="text-xs text-slate-600" data-testid="nomination-state">{nominations ? humanize(nominations.state) : "Loading"}. Naming creates a pending nomination only. It does not assign, accept, or approve. Empty live eligibility means pending-only.</p>
    <ul data-testid="nomination-list" className="text-xs">{(nominations?.history ?? []).map(n => <li key={n.id} data-testid={`nomination-${n.ownerRole}-${n.nominationVersion}`}>{humanize(n.ownerRole)} v{n.nominationVersion}: {n.ownerProfile?.name ?? ownerOf(n.ownerId)} / {humanize(n.state)}{current.some(c => c.id === n.id) ? " (current)" : " (superseded)"}</li>)}</ul>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Staff member" className="rounded border bg-background p-2" value={owner} onChange={e => setOwner(e.target.value)} data-testid="select-nominee"><option value="">Select staff</option>{staff.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <select aria-label="Owner role" className="rounded border bg-background p-2" value={role} onChange={e => setRole(e.target.value as "PRIMARY" | "BACKUP")} data-testid="select-nominee-role"><option value="PRIMARY">Primary</option><option value="BACKUP">Backup</option></select>
      <Button size="sm" variant="outline" disabled={!owner || pending} onClick={() => onNominate({ ownerId: Number(owner), ownerRole: role })} data-testid="button-name-owner">Name as pending nominee</Button>
      <Button size="sm" variant="outline" disabled={!owner || pending} onClick={() => onCheck(Number(owner))} data-testid="button-check-eligibility">Check eligibility</Button>
    </div>
    {current.map(n => <Button key={n.id} size="sm" variant="ghost" onClick={() => onCheck(n.ownerId)} disabled={pending} data-testid={`button-check-current-${n.ownerRole}`}>Check {humanize(n.ownerRole)} nominee</Button>)}
    {shownIds.map(id => { const shown = eligibility[id]; return <p key={id} role="status" data-testid="eligibility-result">{ownerOf(id)}: {shown.eligible ? `Eligible. Governance confirmation ${shown.confirmationReference ?? ""} v${shown.confirmationVersion ?? ""}` : shown.status === "ELIGIBILITY_REQUIRES_GOVERNANCE_CONFIRMATION" ? "ELIGIBILITY_REQUIRES_GOVERNANCE_CONFIRMATION" : `Not eligible: ${shown.reason}`}</p>; })}
    {needsReassignConfirm && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} data-testid="check-reassign" />I confirm replacing the current real assignment</label>}
    <Button size="sm" disabled={!confirmed || pending || (!!needsReassignConfirm && !confirm)} onClick={() => onAssign(confirm)} data-testid="button-assign-for-review">Assign for review</Button>
    {error && <p role="alert" className="text-rose-800" data-testid="nomination-error">{error}</p>}
  </section>;
}
