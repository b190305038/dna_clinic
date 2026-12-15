import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Link } from 'wouter';
import { Pill, Search, ChevronRight } from 'lucide-react';

const THERAPY_COLORS: Record<string, string> = {
  chemotherapy: 'bg-blue-100 text-blue-800 border-blue-200',
  targeted: 'bg-purple-100 text-purple-800 border-purple-200',
  immunotherapy: 'bg-green-100 text-green-800 border-green-200',
  endocrine: 'bg-pink-100 text-pink-800 border-pink-200',
  combination: 'bg-orange-100 text-orange-800 border-orange-200',
  supportive: 'bg-slate-100 text-slate-700 border-slate-200',
};

const LINE_LABELS: Record<string, string> = {
  '1L': '1st Line', '2L': '2nd Line', '3L': '3rd Line',
  neoadjuvant: 'Neoadjuvant', adjuvant: 'Adjuvant',
  maintenance: 'Maintenance', salvage: 'Salvage', palliative: 'Palliative',
};

export default function OncologyProtocols() {
  const [search, setSearch] = useState('');
  const { data: protocols = [], isLoading } = useQuery({
    queryKey: ['onco-protocols'],
    queryFn: () => fetch('/api/oncology/protocols').then(r => r.json()),
  });

  const filtered = (protocols as any[]).filter(p => {
    if (!search) return true;
    const s = search.toLowerCase();
    return p.regimenName?.toLowerCase().includes(s) || p.patientName?.toLowerCase().includes(s) || p.therapyClass?.toLowerCase().includes(s);
  });

  const active = filtered.filter(p => p.status === 'active');
  const completed = filtered.filter(p => p.status === 'completed');
  const other = filtered.filter(p => p.status !== 'active' && p.status !== 'completed');

  const renderGroup = (title: string, items: any[]) => items.length === 0 ? null : (
    <div key={title}>
      <h2 className="text-sm font-bold text-slate-600 uppercase tracking-wide mb-3">{title} ({items.length})</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-6">
        {items.map((p: any) => (
          <Card key={p.id} className={`hover:shadow-md transition-all border ${p.status === 'active' ? 'border-indigo-200 hover:border-indigo-400' : 'hover:border-slate-300'}`}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between mb-2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-800 leading-snug">{p.regimenName}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{p.patientName}</p>
                </div>
                <Badge className={`text-[10px] shrink-0 ml-2 ${p.status === 'active' ? 'bg-green-100 text-green-800' : p.status === 'completed' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'}`}>
                  {p.status}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                <Badge variant="outline" className={`text-[10px] ${THERAPY_COLORS[p.therapyClass] ?? ''}`}>{p.therapyClass}</Badge>
                <Badge variant="outline" className="text-[10px]">{LINE_LABELS[p.lineOfTherapy] ?? p.lineOfTherapy}</Badge>
                <Badge variant="outline" className="text-[10px]">{p.intent}</Badge>
              </div>
              {p.drugs && <p className="text-[11px] text-slate-500 line-clamp-2">{p.drugs}</p>}
              <div className="flex gap-3 mt-2 text-[10px] text-slate-500">
                {p.cycleLength && <span>Cycle: {p.cycleLength}d</span>}
                {p.plannedCycles && <span>Planned: {p.plannedCycles}×</span>}
                {p.startDate && <span>Start: {p.startDate}</span>}
              </div>
              {p.notes && <p className="text-[10px] text-slate-400 mt-1.5 italic line-clamp-1">{p.notes}</p>}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );

  return (
    <MainLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Pill className="h-8 w-8 text-purple-600" />
            Treatment Protocols
          </h1>
          <p className="text-muted-foreground mt-1">
            All oncology regimens — chemotherapy, targeted therapy, immunotherapy, endocrine, combination.
          </p>
        </div>
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search regimen, patient, therapy class…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {isLoading ? <p className="text-sm text-muted-foreground italic">Loading protocols…</p> : (
          <div>
            {renderGroup('Active', active)}
            {renderGroup('Completed', completed)}
            {renderGroup('Other', other)}
            {filtered.length === 0 && (
              <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
                <Pill className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p>No protocols found.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </MainLayout>
  );
}
