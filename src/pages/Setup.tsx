// Settings → Clinic setup: every configurable master list in one place, grouped by area.
import { Banknote, Building2, ClipboardList, FlaskConical, LayoutGrid, Pill, Stethoscope, Users } from 'lucide-react';
import { lazy, Suspense, type ReactNode } from 'react';
import { Link, useLocation, useSearch } from 'wouter';

import { MasterListEditor } from '@/components/MasterListEditor';
import { Card, Embedded, PageHeader, PageSkeleton } from '@/components/ui';
import { MASTER_LISTS, masterOf } from '@/lib/master';
import { cn } from '@/lib/utils';
import { useDB } from '@/store/db';
import type { DB } from '@/store/types';
import { LibrarySection } from './Library';
import { Crumbs } from './RecordsPage';

const Catalogue = lazy(() => import('./investigations/Catalogue').then((m) => ({ default: m.CataloguePage })));
const Team = lazy(() => import('./Team'));
const Roles = lazy(() => import('./Team').then((m) => ({ default: m.RolesPage })));
const Templates = lazy(() => import('./Templates'));
const ClinicProfile = lazy(() => import('./ClinicProfile'));
const wrap = (node: ReactNode) => <Suspense fallback={<PageSkeleton />}>{node}</Suspense>;

type Entry = { key: string; label: string; count: (s: DB) => number; render?: () => ReactNode; href?: string };
const list = (key: string): Entry => {
  const d = MASTER_LISTS.find((l) => l.key === key)!;
  return { key, label: d.label, count: (s) => masterOf(s, key).length, render: () => <MasterListEditor key={key} list={key} /> };
};

const SECTIONS: { title: string; icon: ReactNode; items: Entry[] }[] = [
  { title: 'Diagnostic tests', icon: <FlaskConical />, items: [
    { key: 'tests', label: 'Diagnostic test setup (tests, categories, fees)', count: (s) => s.investigations.length, render: () => wrap(<Catalogue />) },
  ] },
  { title: 'Medicines', icon: <Pill />, items: [
    { key: 'medicines', label: 'Medicines (brands & generics)', count: (s) => s.medicines.length, render: () => <LibrarySection tab="medicines" /> },
    list('medicineCategories'), list('dosageForms'), list('routes'), list('units'),
  ] },
  { title: 'Prescription', icon: <ClipboardList />, items: [
    list('frequencies'), list('durations'), list('instructions'), list('followUpDays'),
    { key: 'advice', label: 'Advice phrases', count: (s) => s.advice.length, render: () => <LibrarySection tab="advice" /> },
    { key: 'templates', label: 'Prescription templates & ready sets', count: (s) => s.templates.length + s.readySets.length, render: () => wrap(<Templates />) },
  ] },
  { title: 'Clinical', icon: <Stethoscope />, items: [
    { key: 'diagnoses', label: 'Diseases & diagnoses (ICD)', count: (s) => s.diagnoses.length, render: () => <LibrarySection tab="diagnoses" /> },
    list('symptoms'), list('complaintDurations'), list('bodyParts'), list('procedures'), list('treatmentTypes'),
  ] },
  { title: 'Organisation', icon: <Building2 />, items: [
    { key: 'clinic', label: 'Clinic profile & letterhead', count: (s) => s.chambers.length, render: () => wrap(<ClinicProfile />) },
    { key: 'departments', label: 'Departments', count: (s) => s.departments.length, render: () => wrap(<Team key="departments" embedded="departments" />) },
    { key: 'staff', label: 'Doctors, physiologists & staff', count: (s) => s.users.length, render: () => wrap(<Team key="staff" embedded="staff" />) },
    { key: 'roles', label: 'Roles & permissions', count: (s) => s.roles.length, render: () => wrap(<Roles />) },
    list('specialties'),
  ] },
  { title: 'Billing', icon: <Banknote />, items: [
    list('paymentMethods'), list('billingCategories'),
    { key: 'fees', label: 'Consultation & report fees', count: (s) => s.chambers.length, href: '/settings/setup?s=clinic&t=details' },
  ] },
];
const ALL = SECTIONS.flatMap((x) => x.items);

export default function Setup() {
  const s = useDB();
  const [, nav] = useLocation();
  const raw = new URLSearchParams(useSearch()).get('s') ?? '';
  const cur = raw === 'fees' ? 'clinic' : raw; // old link: fees now live in the clinic profile
  const entry = ALL.find((e) => e.key === cur);
  const go = (e: Entry) => (e.href ? nav(e.href) : nav(`/settings/setup?s=${e.key}`));
  return (
    <div>
      <PageHeader breadcrumb={<Crumbs items={[{ label: 'Home', href: '/' }, { label: 'Settings', href: '/settings' }, { label: 'Clinic setup', href: '/settings/setup' }, ...(entry ? [{ label: entry.label }] : [])]} />}
        title="Clinic setup" subtitle="All master data in one place. Changes apply immediately everywhere they are used; items already used in patient records can be deactivated but not deleted." />
      <div className="grid gap-5 lg:grid-cols-[250px_1fr]">
        <nav aria-label="Setup sections" className="space-y-3 lg:sticky lg:top-0 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto lg:pr-1 scroll-thin">
          <button type="button" onClick={() => nav('/settings/setup')} className={cn('flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium [&_svg]:size-4', !entry ? 'bg-white text-brand-800 shadow-card ring-1 ring-line' : 'text-muted hover:bg-white/60')}><LayoutGrid /> Overview</button>
          {SECTIONS.map((sec) => (
            <div key={sec.title}>
              <div className="mb-1 flex items-center gap-1.5 px-3 text-2xs font-semibold tracking-wider text-slate-400 uppercase [&_svg]:size-3.5">{sec.icon}{sec.title}</div>
              {sec.items.map((e) => (
                <button key={e.key} type="button" aria-current={e.key === cur ? 'page' : undefined} onClick={() => go(e)} className={cn('flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-label', e.key === cur ? 'bg-white font-semibold text-brand-800 shadow-card ring-1 ring-line' : 'text-slate-600 hover:bg-white/60')}>
                  <span className="truncate">{e.label}{e.href ? ' ↗' : ''}</span><span className="text-caption text-muted">{e.count(s)}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="min-w-0">
          {entry?.render ? <Embedded>{entry.render()}</Embedded> : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {SECTIONS.map((sec) => (
                <Card key={sec.title} className="p-4">
                  <div className="mb-2 flex items-center gap-2 font-semibold [&_svg]:size-4 [&_svg]:text-brand-700">{sec.icon}{sec.title}</div>
                  <ul className="space-y-1 text-sm">
                    {sec.items.map((e) => (
                      <li key={e.key} className="flex items-center justify-between gap-2">
                        {e.href ? <Link href={e.href} className="truncate text-brand-700 hover:underline">{e.label} ↗</Link> : <button type="button" className="truncate text-left text-brand-700 hover:underline" onClick={() => go(e)}>{e.label}</button>}
                        <span className="text-xs text-muted">{e.count(s)}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
              <Card className="p-4 text-sm sm:col-span-2 xl:col-span-3"><Users className="mb-1 size-4 text-brand-700" />Every list supports add, edit, search, filter, activate / deactivate, CSV / Excel export and bulk import with column mapping, preview, duplicate detection and an error report. All changes are recorded in the audit log.</Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
