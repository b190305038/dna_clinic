import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useGetDashboardSummary, useGetWorkflowOverview, useGetRecentActivity, useGetTaskPipeline, useGetRevenueStats } from '@workspace/api-client-react';
import { Users, Calendar, ClipboardList, CheckSquare, Activity, AlertCircle, FileText, ArrowRight } from 'lucide-react';
import { Link } from 'wouter';
import { Skeleton } from '@/components/ui/skeleton';
import { JourneyLaunchActions } from '@/components/clinical/JourneyLaunchActions';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Cell, LineChart, Line } from 'recharts';

function StatCard({ title, value, icon: Icon, description, trend, href }: any) {
  return (
    <Card className="hover-elevate transition-all duration-200 cursor-pointer overflow-hidden border-border/50 bg-card">
      <Link href={href} className="block p-6">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <p className="text-sm font-medium text-muted-foreground">{title}</p>
            <p className="text-3xl font-bold tracking-tight">{value}</p>
          </div>
          <div className="rounded-xl bg-primary/10 p-3">
            <Icon className="h-6 w-6 text-primary" />
          </div>
        </div>
        {description && (
          <div className="mt-4 flex items-center text-sm text-muted-foreground">
            {trend && (
              <span className={trend > 0 ? "text-emerald-500 mr-2" : "text-destructive mr-2"}>
                {trend > 0 ? '↑' : '↓'} {Math.abs(trend)}%
              </span>
            )}
            {description}
          </div>
        )}
      </Link>
    </Card>
  );
}

export default function Dashboard() {
  const { data: summary, isLoading: loadingSummary } = useGetDashboardSummary();
  const { data: workflow, isLoading: loadingWorkflow } = useGetWorkflowOverview();
  const { data: activity, isLoading: loadingActivity } = useGetRecentActivity();
  const { data: pipeline, isLoading: loadingPipeline } = useGetTaskPipeline();
  const { data: revenue, isLoading: loadingRevenue } = useGetRevenueStats();

  return (
    <MainLayout>
      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Clinic Overview</h1>
            <p className="text-muted-foreground mt-1">Today's snapshot and clinical workflow status.</p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/appointments" className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 h-10 px-4 py-2">
              <Calendar className="mr-2 h-4 w-4" />
              Today's Schedule
            </Link>
            <Link href="/patients" className="inline-flex items-center justify-center rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 border border-input bg-background hover:bg-accent hover:text-accent-foreground h-10 px-4 py-2">
              <Users className="mr-2 h-4 w-4" />
              Patient Registry
            </Link>
          </div>
        </div>

        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-foreground">Start a patient journey</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Choose a department to open the shared patient registry and continue the correct clinical pathway.
              </p>
            </div>
            <JourneyLaunchActions />
          </CardContent>
        </Card>

        {/* Primary Stats */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {loadingSummary ? (
            Array(4).fill(0).map((_, i) => <Skeleton key={i} className="h-[140px] w-full rounded-xl" />)
          ) : (
            <>
              <StatCard 
                title="Today's Appointments" 
                value={summary?.todayAppointments || 0} 
                icon={Calendar} 
                href="/appointments"
                description="Scheduled for today"
              />
              <StatCard 
                title="Active Patients" 
                value={summary?.activePatients || 0} 
                icon={Users} 
                href="/patients"
                description={`Out of ${summary?.totalPatients || 0} total`}
              />
              <StatCard 
                title="Pending Tasks" 
                value={summary?.pendingTasks || 0} 
                icon={CheckSquare} 
                href="/tasks"
                description={`${summary?.overdueTasks || 0} overdue`}
                trend={-(summary?.overdueTasks || 0)} // just illustrative
              />
              <StatCard 
                title="Revenue (MTD)" 
                value={`৳${summary?.monthlyRevenue?.toLocaleString() || 0}`} 
                icon={Activity} 
                href="/accounts"
                description={`${summary?.pendingInvoices || 0} unpaid invoices`}
              />
            </>
          )}
        </div>

        <div className="grid gap-6 md:grid-cols-7">
          {/* Patient Workflow Pipeline */}
          <Card className="md:col-span-4 border-border/50">
            <CardHeader>
              <CardTitle>Patient Workflow</CardTitle>
              <CardDescription>Patients currently at each stage of care</CardDescription>
            </CardHeader>
            <CardContent>
              {loadingWorkflow ? (
                <Skeleton className="h-[300px] w-full" />
              ) : (
                <div className="h-[300px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={workflow?.stages || []} margin={{ top: 20, right: 30, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                      <XAxis dataKey="stage" tickLine={false} axisLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                      <YAxis tickLine={false} axisLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                      <RechartsTooltip 
                        cursor={{ fill: 'hsl(var(--muted)/0.5)' }}
                        contentStyle={{ borderRadius: '8px', border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--card))', color: 'hsl(var(--card-foreground))' }}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {workflow?.stages?.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color || `hsl(var(--chart-${(index % 5) + 1}))`} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Action Center / Low Stock */}
          <Card className="md:col-span-3 border-border/50">
            <CardHeader>
              <CardTitle>Action Center</CardTitle>
              <CardDescription>Pending items requiring attention</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <Link href="/intake" className="flex items-center justify-between p-3 rounded-lg border border-border/50 hover:bg-muted/50 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="bg-blue-100 dark:bg-blue-900/30 p-2 rounded-full text-blue-600 dark:text-blue-400">
                      <ClipboardList className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">Intake Forms</p>
                      <p className="text-xs text-muted-foreground">{summary?.pendingTestResults || 0} pending review</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground" />
                </Link>

                <Link href="/test-results" className="flex items-center justify-between p-3 rounded-lg border border-border/50 hover:bg-muted/50 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="bg-purple-100 dark:bg-purple-900/30 p-2 rounded-full text-purple-600 dark:text-purple-400">
                      <Activity className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">Test Results</p>
                      <p className="text-xs text-muted-foreground">{summary?.pendingTestResults || 0} await opinion</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground" />
                </Link>

                <Link href="/inventory" className="flex items-center justify-between p-3 rounded-lg border border-destructive/20 bg-destructive/5 hover:bg-destructive/10 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="bg-destructive/10 p-2 rounded-full text-destructive">
                      <AlertCircle className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-destructive">Low Inventory</p>
                      <p className="text-xs text-destructive/80">{summary?.lowStockItems || 0} items need reorder</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-destructive/70" />
                </Link>

                 <Link href="/referrals" className="flex items-center justify-between p-3 rounded-lg border border-border/50 hover:bg-muted/50 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="bg-amber-100 dark:bg-amber-900/30 p-2 rounded-full text-amber-600 dark:text-amber-400">
                      <Users className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">Internal Referrals</p>
                      <p className="text-xs text-muted-foreground">{summary?.pendingReferrals || 0} pending processing</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground" />
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Revenue Trend */}
          <Card className="border-border/50">
            <CardHeader>
              <CardTitle>Revenue Trend</CardTitle>
              <CardDescription>Monthly revenue overview</CardDescription>
            </CardHeader>
            <CardContent>
              {loadingRevenue ? (
                <Skeleton className="h-[250px] w-full" />
              ) : (
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={revenue?.monthly || []} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                      <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                      <YAxis tickLine={false} axisLine={false} tickFormatter={(val) => `৳${val/1000}k`} tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 12 }} />
                      <RechartsTooltip 
                        formatter={(value: number) => [`৳${value.toLocaleString()}`, 'Revenue']}
                        contentStyle={{ borderRadius: '8px', border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--card))', color: 'hsl(var(--card-foreground))' }}
                      />
                      <Line type="monotone" dataKey="revenue" stroke="hsl(var(--primary))" strokeWidth={3} dot={{ r: 4, fill: 'hsl(var(--primary))' }} activeDot={{ r: 6 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent Activity */}
          <Card className="border-border/50">
            <CardHeader>
              <CardTitle>Recent Clinical Activity</CardTitle>
              <CardDescription>Latest updates across departments</CardDescription>
            </CardHeader>
            <CardContent>
              {loadingActivity ? (
                <div className="space-y-4">
                  {Array(5).fill(0).map((_, i) => (
                    <div key={i} className="flex gap-3">
                      <Skeleton className="h-10 w-10 rounded-full" />
                      <div className="space-y-2 flex-1">
                        <Skeleton className="h-4 w-3/4" />
                        <Skeleton className="h-3 w-1/4" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-6">
                  {activity?.map((item) => (
                    <div key={item.id} className="flex gap-4 items-start">
                      <div className="mt-0.5 rounded-full bg-primary/10 p-2 shrink-0">
                        {item.type === 'consultation' && <Stethoscope className="h-4 w-4 text-primary" />}
                        {item.type === 'test_result' && <Activity className="h-4 w-4 text-primary" />}
                        {item.type === 'appointment' && <Calendar className="h-4 w-4 text-primary" />}
                        {item.type === 'referral' && <FileText className="h-4 w-4 text-primary" />}
                        {!['consultation', 'test_result', 'appointment', 'referral'].includes(item.type) && <ClipboardList className="h-4 w-4 text-primary" />}
                      </div>
                      <div className="space-y-1 flex-1">
                        <p className="text-sm font-medium leading-none">
                          {item.description}
                        </p>
                        <div className="flex items-center text-xs text-muted-foreground gap-2">
                          <span className="font-medium text-foreground/80">{item.patientName}</span>
                          <span>•</span>
                          <span>{item.staffName}</span>
                          <span>•</span>
                          <span>{new Date(item.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                  {(!activity || activity.length === 0) && (
                    <div className="text-center py-8 text-muted-foreground">No recent activity.</div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </MainLayout>
  );
}

// Temporary icon imports specifically for activity map
import { Stethoscope } from 'lucide-react';
