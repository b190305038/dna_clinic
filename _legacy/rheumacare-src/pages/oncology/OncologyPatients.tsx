import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Link } from 'wouter';
import { Microscope, Search, ChevronRight, Users, Activity, Calendar } from 'lucide-react';

const CANCER_COLORS: Record<string, string> = {
  'Breast Cancer': 'bg-pink-100 text-pink-800 border-pink-200',
  'Non-Small Cell Lung Cancer': 'bg-blue-100 text-blue-800 border-blue-200',
  'Ovarian Cancer': 'bg-purple-100 text-purple-800 border-purple-200',
  'Colorectal Cancer': 'bg-orange-100 text-orange-800 border-orange-200',
  'Cervical Cancer': 'bg-rose-100 text-rose-800 border-rose-200',
  'Diffuse Large B-Cell Lymphoma': 'bg-indigo-100 text-indigo-800 border-indigo-200',
};

export default function OncologyPatients() {
  const [search, setSearch] = useState('');
  const { data: profiles = [], isLoading } = useQuery({
    queryKey: ['onco-profiles'],
    queryFn: () => fetch('/api/oncology/profiles').then(r => r.json()),
  });

  const filtered = (profiles as any[]).filter((p: any) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      `${p.patient?.firstName} ${p.patient?.lastName}`.toLowerCase().includes(s) ||
      p.cancerType?.toLowerCase().includes(s) ||
      p.icd10Code?.toLowerCase().includes(s)
    );
  });

  return (
    <MainLayout>
      <div className="space-y-6">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
              <Users className="h-8 w-8 text-rose-600" />
              Oncology Patients
            </h1>
            <p className="text-muted-foreground mt-1">Cancer patient registry — {(profiles as any[]).length} patients enrolled.</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search by name, cancer type, ICD code..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        {isLoading ? (
          <p className="text-muted-foreground italic text-sm">Loading patients…</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((p: any) => (
              <Link key={p.id} href={`/oncology/patients/${p.id}`}>
                <Card className="hover:shadow-md hover:border-rose-300 transition-all cursor-pointer h-full">
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <div className="h-11 w-11 rounded-full bg-rose-100 flex items-center justify-center text-rose-700 font-bold text-base">
                          {p.patient?.firstName?.[0]}{p.patient?.lastName?.[0]}
                        </div>
                        <div>
                          <h3 className="font-bold text-sm">{p.patient?.firstName} {p.patient?.lastName}</h3>
                          <p className="text-xs text-muted-foreground">ID: ONC-{String(p.patientId).padStart(4, '0')}</p>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                    </div>

                    <Badge className={`text-[11px] mb-2 ${CANCER_COLORS[p.cancerType] ?? 'bg-slate-100 text-slate-700'}`}>
                      {p.cancerType}
                    </Badge>

                    <div className="space-y-1.5 pt-2 border-t border-slate-100">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground flex items-center gap-1"><Activity className="h-3 w-3" /> Stage</span>
                        <span className="font-semibold">{p.tnmStage ?? '—'}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground flex items-center gap-1"><Microscope className="h-3 w-3" /> ICD-10</span>
                        <span className="font-mono font-semibold">{p.icd10Code ?? '—'}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground flex items-center gap-1"><Calendar className="h-3 w-3" /> Diagnosed</span>
                        <span className="font-semibold">{p.diagnosisDate ?? '—'}</span>
                      </div>
                      <div className="flex justify-between text-xs pt-1">
                        <span className="text-muted-foreground">Status</span>
                        <Badge variant="outline" className={`text-[10px] ${p.status === 'active' ? 'border-green-200 text-green-700 bg-green-50' : p.status === 'remission' ? 'border-blue-200 text-blue-700 bg-blue-50' : 'border-slate-200'}`}>
                          {p.status}
                        </Badge>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
        {!isLoading && filtered.length === 0 && (
          <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
            <Microscope className="h-10 w-10 mx-auto mb-3 opacity-30" />
            <p>No oncology patients found.</p>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
