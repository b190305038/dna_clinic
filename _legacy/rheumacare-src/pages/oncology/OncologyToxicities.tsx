import { useQuery } from '@tanstack/react-query';
import { MainLayout } from '@/components/layout/MainLayout';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

const GRADE_CONFIG: Record<number, { color: string; label: string }> = {
  1: { color: 'bg-green-100 text-green-800 border-green-200',  label: 'Grade 1 — Mild' },
  2: { color: 'bg-amber-100 text-amber-800 border-amber-200',  label: 'Grade 2 — Moderate' },
  3: { color: 'bg-orange-100 text-orange-800 border-orange-200', label: 'Grade 3 — Severe' },
  4: { color: 'bg-red-100 text-red-800 border-red-200',        label: 'Grade 4 — Life-threatening' },
  5: { color: 'bg-black text-white border-black',              label: 'Grade 5 — Death' },
};

export default function OncologyToxicities() {
  const { data: toxicities = [], isLoading } = useQuery({
    queryKey: ['onco-toxicities'],
    queryFn: () => fetch('/api/oncology/toxicities').then(r => r.json()),
  });

  const byGrade = [1, 2, 3, 4, 5].map(g => ({
    grade: g,
    count: (toxicities as any[]).filter(t => t.ctcaeGrade === g).length,
  }));

  const byType = (toxicities as any[]).reduce((acc: Record<string, number>, t) => {
    acc[t.toxicityType] = (acc[t.toxicityType] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <MainLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <AlertTriangle className="h-8 w-8 text-amber-600" />
            Toxicity Monitor
          </h1>
          <p className="text-muted-foreground mt-1">CTCAE-graded adverse events across all oncology patients.</p>
        </div>

        {/* Grade distribution */}
        <div className="grid grid-cols-5 gap-3">
          {byGrade.map(({ grade, count }) => (
            <Card key={grade} className={`${grade >= 3 && count > 0 ? 'border-red-300' : ''}`}>
              <CardContent className="p-4 text-center">
                <div className="text-2xl font-bold">{count}</div>
                <Badge className={`text-[10px] mt-1 ${GRADE_CONFIG[grade]?.color}`}>Grade {grade}</Badge>
                <p className="text-[10px] text-muted-foreground mt-1">{grade >= 3 ? (grade === 3 ? 'Severe' : grade === 4 ? 'Life-threat' : 'Fatal') : grade === 1 ? 'Mild' : 'Moderate'}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          {/* Toxicity type summary */}
          <Card>
            <CardHeader className="py-3 px-4 border-b">
              <CardTitle className="text-sm">By Toxicity Type</CardTitle>
            </CardHeader>
            <CardContent className="p-3">
              <div className="space-y-1.5">
                {Object.entries<number>(byType).sort((a, b) => b[1] - a[1]).map(([type, count]) => (
                  <div key={type} className="flex items-center justify-between text-xs px-1">
                    <span className="capitalize text-slate-700">{type}</span>
                    <Badge variant="outline" className="text-[10px]">{count as number}</Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Full toxicity log */}
          <div className="lg:col-span-2">
            <Card>
              <CardHeader className="py-3 px-4 border-b">
                <CardTitle className="text-sm">All Toxicity Events</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                {isLoading ? <p className="p-4 text-sm text-muted-foreground italic">Loading…</p> : (
                  <div className="divide-y divide-slate-100">
                    {(toxicities as any[]).map((t: any) => (
                      <div key={t.id} className="flex items-start gap-3 p-3 hover:bg-slate-50/50">
                        <Badge variant="outline" className={`text-[10px] shrink-0 ${GRADE_CONFIG[t.ctcaeGrade]?.color}`}>G{t.ctcaeGrade}</Badge>
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold capitalize">{t.toxicityType}</span>
                            {t.requiresHospitalization === 'yes' && (
                              <Badge className="text-[9px] bg-red-100 text-red-700">Hospitalised</Badge>
                            )}
                            {t.resolution && <CheckCircle2 className="h-3 w-3 text-green-500 shrink-0" />}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5">{t.patientName}</p>
                          {t.management && <p className="text-[11px] text-slate-600 mt-1">{t.management}</p>}
                        </div>
                        <div className="text-[10px] text-slate-400 text-right shrink-0">
                          <div>{t.onset ?? '—'}</div>
                          {t.resolution && <div className="text-green-600">→ {t.resolution}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </MainLayout>
  );
}
