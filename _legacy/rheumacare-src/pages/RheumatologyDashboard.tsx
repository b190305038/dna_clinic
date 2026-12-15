import { useQuery } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Link } from 'wouter';
import {
  Users, Calendar, Activity, Syringe, AlertTriangle,
  ClipboardList, ArrowRight, Stethoscope, TrendingUp,
  ThermometerSun, Wind,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend,
} from 'recharts';

const SEVERITY_COLORS: Record<string, string> = {
  mild: '#22c55e',
  moderate: '#f59e0b',
  severe: '#ef4444',
};

const CONDITION_COLORS = [
  '#6366f1', '#8b5cf6', '#ec4899', '#f43f5e',
  '#f97316', '#eab308', '#14b8a6', '#3b82f6',
];

const STATUS_COLORS: Record<string, string> = {
  completed: 'bg-green-100 text-green-800',
  pending: 'bg-amber-100 text-amber-800',
  scheduled: 'bg-blue-100 text-blue-800',
  cancelled: 'bg-red-100 text-red-800',
};

function KpiCard({
  title, value, sub, icon: Icon, color, href,
}: {
  title: string; value: string | number; sub?: string;
  icon: React.ElementType; color: string; href?: string;
}) {
  const inner = (
    <Card className="hover:shadow-md transition-shadow cursor-default">
      <CardContent className="pt-5 pb-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{title}</p>
            <p className="text-3xl font-bold mt-1">{value}</p>
            {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
          </div>
          <div className={`p-2.5 rounded-full ${color}`}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export default function RheumatologyDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ['rheum-dashboard'],
    queryFn: () => fetch('/api/rheumatology/dashboard').then(r => r.json()),
  });

  if (isLoading) {
    return (
      <MainLayout>
        <div className="space-y-6 animate-pulse">
          <div className="h-8 w-64 bg-muted rounded" />
          <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-28 bg-muted rounded-lg" />
            ))}
          </div>
        </div>
      </MainLayout>
    );
  }

  const s = data?.summary ?? {};
  const topConditions: { condition: string; count: number }[] = data?.topConditions ?? [];
  const severityDist: { severity: string; count: number }[] = data?.severityDistribution ?? [];
  const topBiologics: { name: string; count: number }[] = data?.topBiologics ?? [];
  const recentConsultations: any[] = data?.recentConsultations ?? [];

  return (
    <MainLayout>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Stethoscope className="h-8 w-8 text-indigo-600" />
            Rheumatology Dashboard
          </h1>
          <p className="text-muted-foreground mt-1">
            Patient overview, disease activity, biologics &amp; clinical workflow.
          </p>
        </div>

        {/* KPI row 1 */}
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          <KpiCard
            title="Active Patients"
            value={s.activePatients ?? 0}
            sub={`${s.totalPatients ?? 0} total enrolled`}
            icon={Users}
            color="bg-indigo-100 text-indigo-600"
            href="/patients"
          />
          <KpiCard
            title="Today's Appointments"
            value={s.todayAppointments ?? 0}
            sub="scheduled today"
            icon={Calendar}
            color="bg-blue-100 text-blue-600"
            href="/appointments"
          />
          <KpiCard
            title="Active Diagnoses"
            value={s.activeDiagnoses ?? 0}
            sub="across all patients"
            icon={Activity}
            color="bg-rose-100 text-rose-600"
            href="/diagnoses"
          />
          <KpiCard
            title="On Biologics / DMARDs"
            value={s.biologicsCount ?? 0}
            sub="patients currently on treatment"
            icon={Syringe}
            color="bg-violet-100 text-violet-600"
            href="/injections"
          />
        </div>

        {/* KPI row 2 — symptom signals */}
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
          <KpiCard
            title="Pending Follow-ups"
            value={s.pendingFollowUps ?? 0}
            sub="upcoming consultation reviews"
            icon={ClipboardList}
            color="bg-amber-100 text-amber-600"
            href="/consultations"
          />
          <KpiCard
            title="Pending Tests"
            value={s.pendingTests ?? 0}
            sub="awaiting processing"
            icon={AlertTriangle}
            color="bg-orange-100 text-orange-600"
            href="/test-orders"
          />
          <KpiCard
            title="Avg Pain Scale"
            value={s.avgPainScale != null ? `${s.avgPainScale} / 10` : 'N/A'}
            sub="across intake assessments"
            icon={ThermometerSun}
            color="bg-red-100 text-red-600"
          />
          <KpiCard
            title="Morning Stiffness"
            value={s.stiffnessRate != null ? `${s.stiffnessRate}%` : 'N/A'}
            sub="of assessed patients report it"
            icon={Wind}
            color="bg-sky-100 text-sky-600"
          />
        </div>

        {/* Charts row */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Top conditions bar */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-indigo-500" />
                Top Active Conditions
              </CardTitle>
            </CardHeader>
            <CardContent>
              {topConditions.length === 0 ? (
                <p className="text-sm text-muted-foreground italic">No active diagnoses.</p>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={topConditions} layout="vertical" margin={{ left: 8, right: 16 }}>
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis
                      type="category"
                      dataKey="condition"
                      width={165}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip formatter={(v) => [`${v} patients`, 'Count']} />
                    <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                      {topConditions.map((_, i) => (
                        <Cell key={i} fill={CONDITION_COLORS[i % CONDITION_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          {/* Severity pie */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Activity className="h-4 w-4 text-rose-500" />
                Disease Severity Distribution
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col items-center">
              {severityDist.every(d => d.count === 0) ? (
                <p className="text-sm text-muted-foreground italic">No data.</p>
              ) : (
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie
                      data={severityDist}
                      dataKey="count"
                      nameKey="severity"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      label={({ severity, percent }) =>
                        `${severity} ${(percent * 100).toFixed(0)}%`
                      }
                      labelLine={false}
                    >
                      {severityDist.map((entry) => (
                        <Cell key={entry.severity} fill={SEVERITY_COLORS[entry.severity] ?? '#94a3b8'} />
                      ))}
                    </Pie>
                    <Legend />
                    <Tooltip formatter={(v, name) => [`${v} patients`, name]} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Bottom row */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Biologic/DMARD breakdown */}
          <Card>
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <Syringe className="h-4 w-4 text-violet-500" />
                Active Biologics &amp; DMARDs
              </CardTitle>
              <Link href="/injections" className="text-xs text-primary flex items-center gap-1 hover:underline">
                View all <ArrowRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            <CardContent>
              {topBiologics.length === 0 ? (
                <p className="text-sm text-muted-foreground italic">No active biologic/DMARD records.</p>
              ) : (
                <div className="space-y-2">
                  {topBiologics.map((b, i) => (
                    <div key={i} className="flex items-center justify-between">
                      <span className="text-sm font-medium">{b.name}</span>
                      <div className="flex items-center gap-2">
                        <div
                          className="h-2 rounded-full bg-violet-400"
                          style={{ width: `${Math.max(24, (b.count / (topBiologics[0]?.count || 1)) * 120)}px` }}
                        />
                        <span className="text-xs text-muted-foreground w-8 text-right">{b.count}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent consultations */}
          <Card>
            <CardHeader className="pb-2 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <Stethoscope className="h-4 w-4 text-indigo-500" />
                Recent Consultations
              </CardTitle>
              <Link href="/consultations" className="text-xs text-primary flex items-center gap-1 hover:underline">
                View all <ArrowRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            <CardContent>
              {recentConsultations.length === 0 ? (
                <p className="text-sm text-muted-foreground italic">No consultations recorded.</p>
              ) : (
                <div className="space-y-3">
                  {recentConsultations.map((c: any) => (
                    <div key={c.id} className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{c.patientName}</p>
                        <p className="text-xs text-muted-foreground truncate">{c.diagnosis ?? '—'}</p>
                        {c.followUpDate && (
                          <p className="text-xs text-indigo-600 mt-0.5">Follow-up: {c.followUpDate}</p>
                        )}
                      </div>
                      <Badge className={`shrink-0 text-xs ${STATUS_COLORS[c.status] ?? 'bg-slate-100 text-slate-700'}`}>
                        {c.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </MainLayout>
  );
}
