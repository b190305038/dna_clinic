// Clinic setup → Clinic profile & letterhead: the one place for clinic identity (audit OV-16).
// Details, hours & fees (chamber) · Letterhead & print · Names, logo & patient fields (settings).
import { Building2, FileType2, Palette } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useLocation, useSearch } from 'wouter';

import { PageSkeleton, Tabs } from '@/components/ui';
import { db } from '@/store/db';
import type { Settings as SettingsT } from '@/store/types';
import { ClinicSettings } from './Settings';

const Team = lazy(() => import('./Team'));
const LetterheadEditor = lazy(() => import('./Templates').then((m) => ({ default: m.LetterheadEditor })));

type T = 'details' | 'letterhead' | 'identity';

export default function ClinicProfile() {
  const [, nav] = useLocation();
  const q = new URLSearchParams(useSearch());
  const t = (['details', 'letterhead', 'identity'].includes(q.get('t') ?? '') ? q.get('t') : 'details') as T;
  const patch = (p: Partial<SettingsT>, summary = 'Updated clinic settings') => db.patch((st) => ({ settings: { ...st.settings, ...p } }), { action: 'settings', entity: 'settings', summary });
  return (
    <div>
      <Tabs
        className="mb-4"
        value={t}
        onChange={(v) => nav(`/settings/setup?s=clinic&t=${v}`, { replace: true })}
        tabs={[
          { value: 'details', label: 'Details, hours & fees', icon: <Building2 /> },
          { value: 'letterhead', label: 'Letterhead & print', icon: <Palette /> },
          { value: 'identity', label: 'Names, logo & patient fields', icon: <FileType2 /> },
        ]}
      />
      <Suspense fallback={<PageSkeleton />}>
        {t === 'details' && <Team key="clinic" embedded="clinic" />}
        {t === 'letterhead' && <LetterheadEditor />}
        {t === 'identity' && <ClinicSettings patch={patch} />}
      </Suspense>
    </div>
  );
}
