/**
 * Data-driven departments: every department inside the clinic is described by data
 * (modules, icon, access roles, safety note). Navigation, dashboards, record forms and
 * filters all read from here, so a newly added department behaves like the built-in ones.
 */
import {
  Activity, Baby, Bone, Brain, Ear, Eye, HeartPulse, Layers, Microscope, Ribbon, Stethoscope, Syringe, Wind,
  type LucideIcon,
} from 'lucide-react';

import { KINDS } from '@/lib/kinds';
import { currentUser } from '@/store/db';
import type { DB, Department, RecordKind } from '@/store/types';

export const MODULE_GROUPS: { id: string; title: string; kinds: RecordKind[] }[] = [
  { id: 'core', title: 'Core clinical', kinds: ['consultation', 'intake', 'diagnosis', 'testOrder', 'testResult', 'referral'] },
  { id: 'care', title: 'Care plans', kinds: ['exercise', 'diet', 'injection'] },
  { id: 'onc', title: 'Oncology modules', kinds: ['oncProfile', 'oncPathology', 'oncImaging', 'oncBiomarker', 'oncProtocol', 'oncCycle', 'oncToxicity', 'oncResponse'] },
  { id: 'neph', title: 'Nephrology modules', kinds: ['nephProfile', 'nephLab', 'nephDialysis', 'nephAccess', 'nephTransplant', 'nephFollowup'] },
];
export const ALL_MODULES = MODULE_GROUPS.flatMap((g) => g.kinds);
export const CORE_MODULES: RecordKind[] = [...MODULE_GROUPS[0].kinds, ...MODULE_GROUPS[1].kinds];
/** modules that act as the department's patient profile (shown on the department patient list) */
export const PROFILE_KINDS: RecordKind[] = ['oncProfile', 'nephProfile'];

const GROUP = (id: string) => MODULE_GROUPS.find((g) => g.id === id)!.kinds;
export const DEFAULT_MODULES: Record<string, RecordKind[]> = {
  rheumatology: CORE_MODULES,
  oncology: [...GROUP('core'), ...GROUP('onc')],
  nephrology: [...GROUP('core'), ...GROUP('neph')],
};

export const DEPT_ICONS: Record<string, { icon: LucideIcon; label: string }> = {
  activity: { icon: Activity, label: 'Joints / activity' },
  ribbon: { icon: Ribbon, label: 'Cancer ribbon' },
  heart: { icon: HeartPulse, label: 'Heart / kidney' },
  stethoscope: { icon: Stethoscope, label: 'Stethoscope' },
  brain: { icon: Brain, label: 'Brain' },
  bone: { icon: Bone, label: 'Bone' },
  lungs: { icon: Wind, label: 'Lungs' },
  baby: { icon: Baby, label: 'Child' },
  eye: { icon: Eye, label: 'Eye' },
  ear: { icon: Ear, label: 'ENT' },
  lab: { icon: Microscope, label: 'Laboratory' },
  syringe: { icon: Syringe, label: 'Procedure' },
  layers: { icon: Layers, label: 'General' },
};
export const deptIcon = (d?: Department): LucideIcon => DEPT_ICONS[d?.icon ?? '']?.icon ?? Layers;

/** Modules a department uses (falls back to sensible defaults for older data). */
export const deptModules = (d: Department): RecordKind[] => (d.modules ?? DEFAULT_MODULES[d.id] ?? CORE_MODULES).filter((k) => KINDS[k]);
export const deptProfileKind = (d: Department): RecordKind | undefined => deptModules(d).find((k) => PROFILE_KINDS.includes(k));
/** Specialty modules (not core / care) — these get their own menu entries. */
export const deptSpecialtyModules = (d: Department) => deptModules(d).filter((k) => !CORE_MODULES.includes(k) && !PROFILE_KINDS.includes(k));

export const deptHref = (id: string) => `/departments/${id}`;
/** URL of a module page filtered to one department. */
export const moduleHref = (kind: RecordKind, dept?: string) => {
  if (PROFILE_KINDS.includes(kind) && dept) return `${deptHref(dept)}/patients`;
  return dept ? `${KINDS[kind].route}?dept=${dept}` : KINDS[kind].route;
};

/** Is this record kind organised by department at all? (inventory, research etc. are not) */
export const isDeptKind = (kind: RecordKind) => ALL_MODULES.includes(kind);

/** Department ids the signed-in user may open: active, allowed for their role and in their assignment. */
export function userDepartments(s: DB): string[] {
  const u = currentUser(s);
  const active = (s.departments ?? []).filter((d) => d.active);
  if (!u || u.role === 'owner') return active.map((d) => d.id);
  return active
    .filter((d) => !d.roles?.length || d.roles.includes(u.role))
    .filter((d) => !u.departments?.length || u.departments.includes(d.id))
    .map((d) => d.id);
}

/** Departments (in the user's scope) that use a given module. */
export function deptsForKind(s: DB, kind: RecordKind, scope = userDepartments(s)): Department[] {
  return (s.departments ?? []).filter((d) => d.active && scope.includes(d.id) && deptModules(d).includes(kind));
}

/** Why a user cannot open a department, or null if they can. */
export function deptAccessReason(s: DB, d: Department): string | null {
  const u = currentUser(s);
  if (!d.active) return `${d.name} is currently inactive.`;
  if (!u || u.role === 'owner') return null;
  if (d.roles?.length && !d.roles.includes(u.role)) return `Your role is not permitted in ${d.name}.`;
  if (u.departments?.length && !u.departments.includes(d.id)) return `Your account is not assigned to ${d.name}.`;
  return null;
}

/** Staff who can work in a department (role allowed and assigned, or unrestricted). */
export function deptStaff(s: DB, d: Department) {
  return s.users.filter((u) => u.status !== 'suspended' && (u.role === 'owner' || ((!d.roles?.length || d.roles.includes(u.role)) && (!u.departments?.length || u.departments.includes(d.id)))));
}
