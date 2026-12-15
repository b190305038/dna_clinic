import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Syringe, Search, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

const DOSING_CONFIG: Record<string, string> = {
  'on-schedule':  'bg-green-100 text-green-800 border-green-200',
  'delayed':      'bg-amber-100 text-amber-800 border-amber-200',
  'modified':     'bg-orange-100 text-orange-800 border-orange-200',
  'held':         'bg-red-100 text-red-700 border-red-200',
  'discontinued': 'bg-slate-200 text-slate-600 border-slate-300',
};

const STATUS_CONFIG: Record<string, string> = {
  completed: 'bg-green-100 text-green-700',
  scheduled: 'bg-blue-100 text-blue-700',
  'in-progress': 'bg-amber-100 text-amber-700',
  missed: 'bg-red-100 text-red-700',
};

export default function OncologyCycles() {
  const [search, setSearch] = useState('');
  const { data: cycles = [], isLoading } = useQuery({
    queryKey: ['onco-cycles'],
    queryFn: () => fetch('/api/oncology/cycles').then(r => r.json()),
  });

  const filtered = (cycles as any[]).filter(c => {
    if (!search) return true;
    const s = search.toLowerCase();
    return c.patientName?.toLowerCase().includes(s);
  });

  const stats = {
    total: filtered.length,
    onSchedule: filtered.filter(c => c.dosingStatus === 'on-schedule').length,
    delayed: filtered.filter(c => c.dosingStatus === 'delayed').length,
    modified: filtered.filter(c => c.dosingStatus === 'modified').length,
    scheduled: filtered.filter(c => c.status === 'scheduled').length,
  };

  // Group by patient
  const byPatient = filtered.reduce((acc: Record<string, any[]>, c) => {
    const name = c.patientName ?? 'Unknown';
    if (!acc[name]) acc[name] = [];
    acc[name].push(c);
    return acc;
  }, {});

  return (
    <MainLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Syringe className="h-8 w-8 text-teal-600" />
            Cycle Management
          </h1>
          <p className="text-muted-foreground mt-1">Track treatment cycles, dose modifications, delays and response assessments.</p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Total Cycles', value: stats.total, icon: Syringe, color: 'text-teal-600' },
            { label: 'On Schedule', value: stats.onSchedule, icon: CheckCircle2, color: 'text-green-600' },
            { label: 'Delayed', value: stats.delayed, icon: Clock, color: 'text-amber-600' },
            { label: 'Dose Modified', value: stats.modified, icon: AlertTriangle, color: 'text-orange-600' },
          ].map(k => (
            <Card key={k.label}>
              <CardContent className="p-4 flex items-center gap-3">
                <k.icon className={`h-6 w-6 ${k.color}`} />
                <div>
                  <p className="text-xl font-bold">{k.value}</p>
                  <p className="text-xs text-muted-foreground">{k.label}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Filter by patient name…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        {isLoading ? <p className="text-sm text-muted-foreground italic">Loading cycles…</p> : (
          <div className="space-y-6">
            {(Object.entries(byPatient) as [string, any[]][]).map(([name, patCycles]) => (
              <Card key={name}>
                <CardHeader className="py-3 px-4 border-b bg-slate-50/50">
                  <CardTitle className="text-sm">{name}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">({patCycles.length} cycles)</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b bg-slate-50 text-slate-500">
                          {['Cycle', 'Scheduled', 'Actual', 'Status', 'Dosing', 'Modification', 'Delay', 'Notes'].map(h => (
                            <th key={h} className="text-left px-3 py-2 font-semibold">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {patCycles.sort((a, b) => a.cycleNumber - b.cycleNumber).map((c: any) => (
                          <tr key={c.id} className="border-b border-slate-100 hover:bg-slate-50/50">
                            <td className="px-3 py-2 font-bold">{c.cycleNumber}</td>
                            <td className="px-3 py-2">{c.scheduledDate ?? '—'}</td>
                            <td className="px-3 py-2">{c.actualDate ?? '—'}</td>
                            <td className="px-3 py-2">
                              <Badge className={`text-[10px] ${STATUS_CONFIG[c.status] ?? 'bg-slate-100'}`}>{c.status}</Badge>
                            </td>
                            <td className="px-3 py-2">
                              <Badge variant="outline" className={`text-[10px] ${DOSING_CONFIG[c.dosingStatus] ?? ''}`}>{c.dosingStatus}</Badge>
                            </td>
                            <td className="px-3 py-2 text-orange-700 font-medium">{c.doseModificationPercent ? `${c.doseModificationPercent}%` : '—'}</td>
                            <td className="px-3 py-2 text-amber-700">{c.delayDays ? `+${c.delayDays}d` : '—'}</td>
                            <td className="px-3 py-2 text-slate-500 max-w-[200px] truncate">{c.notes ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </MainLayout>
  );
}
