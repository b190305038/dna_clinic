import { useQuery } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Link } from 'wouter';
import {
  Microscope, Users, Activity, Syringe, AlertTriangle,
  FlaskConical, TrendingUp, ChevronRight, Pill,
} from 'lucide-react';

const THERAPY_COLORS: Record<string, string> = {
  chemotherapy: 'bg-blue-100 text-blue-800',
  targeted: 'bg-purple-100 text-purple-800',
  immunotherapy: 'bg-green-100 text-green-800',
  endocrine: 'bg-pink-100 text-pink-800',
  combination: 'bg-orange-100 text-orange-800',
  supportive: 'bg-slate-100 text-slate-700',
};

const CANCER_COLORS: Record<string, string> = {
  'Breast Cancer': 'bg-pink-100 text-pink-800',
  'Non-Small Cell Lung Cancer': 'bg-blue-100 text-blue-800',
  'Ovarian Cancer': 'bg-purple-100 text-purple-800',
  'Colorectal Cancer': 'bg-orange-100 text-orange-800',
  'Cervical Cancer': 'bg-rose-100 text-rose-800',
  'Diffuse Large B-Cell Lymphoma': 'bg-indigo-100 text-indigo-800',
};

export default function OncologyDashboard() {
  const { data: dash } = useQuery({
    queryKey: ['onco-dash'],
    queryFn: () => fetch('/api/oncology/dashboard').then(r => r.json()),
  });
  const { data: profiles = [] } = useQuery({
    queryKey: ['onco-profiles'],
    queryFn: () => fetch('/api/oncology/profiles').then(r => r.json()),
  });
  const { data: protocols = [] } = useQuery({
    queryKey: ['onco-protocols'],
    queryFn: () => fetch('/api/oncology/protocols').then(r => r.json()),
  });
  const { data: toxicities = [] } = useQuery({
    queryKey: ['onco-toxicities'],
    queryFn: () => fetch('/api/oncology/toxicities').then(r => r.json()),
  });

  const activeProtocols = (protocols as any[]).filter(p => p.status === 'active');
  const grade3Plus = (toxicities as any[]).filter((t: any) => t.ctcaeGrade >= 3);

  return (
    <MainLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Microscope className="h-8 w-8 text-rose-600" />
            Oncology Dashboard
          </h1>
          <p className="text-muted-foreground mt-1">Cancer patient management — protocols, cycles, biomarkers & toxicity monitoring.</p>
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Oncology Patients', value: dash?.totalPatients ?? (profiles as any[]).length, icon: Users, color: 'text-rose-600', bg: 'bg-rose-50' },
            { label: 'Active Protocols', value: dash?.activeProtocols ?? activeProtocols.length, icon: Pill, color: 'text-purple-600', bg: 'bg-purple-50' },
            { label: 'Upcoming Cycles', value: dash?.upcomingCycles ?? 0, icon: Syringe, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'Grade 3+ Toxicities', value: dash?.grade34Toxicities ?? grade3Plus.length, icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50' },
          ].map(k => (
            <Card key={k.label}>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-muted-foreground">{k.label}</p>
                    <p className="text-3xl font-bold mt-1">{k.value ?? '—'}</p>
                  </div>
                  <div className={`${k.bg} p-3 rounded-full`}>
                    <k.icon className={`h-6 w-6 ${k.color}`} />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Cancer type distribution */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2"><TrendingUp className="h-4 w-4" />Patients by Cancer Type</CardTitle>
            </CardHeader>
            <CardContent>
              {Object.entries(dash?.byCancer ?? {}).length === 0 ? (
                <p className="text-xs text-muted-foreground italic">Loading…</p>
              ) : (
                <div className="space-y-2">
                  {Object.entries(dash?.byCancer ?? {}).map(([type, count]: [string, any]) => (
                    <div key={type} className="flex items-center justify-between">
                      <Badge className={`text-xs ${CANCER_COLORS[type] ?? 'bg-slate-100 text-slate-700'}`}>{type}</Badge>
                      <span className="text-sm font-bold text-slate-700">{count}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Active protocols */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2"><Activity className="h-4 w-4" />Active Treatment Protocols</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {activeProtocols.slice(0, 6).map((p: any) => (
                  <div key={p.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">{p.patientName}</p>
                      <p className="text-xs text-slate-500 truncate">{p.regimenName}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge className={`text-[10px] ${THERAPY_COLORS[p.therapyClass] ?? 'bg-slate-100'}`}>{p.therapyClass}</Badge>
                      <Badge variant="outline" className="text-[10px]">{p.lineOfTherapy}</Badge>
                    </div>
                  </div>
                ))}
                {activeProtocols.length === 0 && <p className="text-xs text-muted-foreground italic">No active protocols.</p>}
              </div>
            </CardContent>
          </Card>

          {/* Recent toxicities */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500" />Recent Toxicity Events</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {(toxicities as any[]).slice(0, 6).map((t: any) => (
                  <div key={t.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0">
                    <div className="flex-1">
                      <p className="text-xs font-semibold text-slate-800 capitalize">{t.toxicityType}</p>
                      <p className="text-xs text-slate-500">{t.patientName}</p>
                    </div>
                    <Badge className={`text-[10px] shrink-0 ${t.ctcaeGrade >= 3 ? 'bg-red-100 text-red-800' : t.ctcaeGrade >= 2 ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800'}`}>
                      Grade {t.ctcaeGrade}
                    </Badge>
                  </div>
                ))}
                {(toxicities as any[]).length === 0 && <p className="text-xs text-muted-foreground italic">No toxicities recorded.</p>}
              </div>
            </CardContent>
          </Card>

          {/* Quick links */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2"><FlaskConical className="h-4 w-4" />Quick Navigation</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                {[
                  { href: '/oncology/patients', label: 'Oncology Patient Registry', desc: 'View & register cancer patients' },
                  { href: '/oncology/protocols', label: 'Treatment Protocols', desc: 'Manage regimens & lines of therapy' },
                  { href: '/oncology/cycles', label: 'Cycle Management', desc: 'Track doses, delays & modifications' },
                  { href: '/oncology/toxicities', label: 'Toxicity Monitor', desc: 'CTCAE grading & adverse events' },
                  { href: '/research/cfp', label: 'CFP Research Tracker', desc: 'Manage calls for papers pipeline' },
                ].map(link => (
                  <Link key={link.href} href={link.href}>
                    <div className="flex items-center justify-between p-2.5 rounded-lg hover:bg-muted transition-colors cursor-pointer group">
                      <div>
                        <p className="text-sm font-medium group-hover:text-primary">{link.label}</p>
                        <p className="text-xs text-muted-foreground">{link.desc}</p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary" />
                    </div>
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </MainLayout>
  );
}
