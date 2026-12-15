import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  BookOpen, Search, ExternalLink, ChevronDown, ChevronUp,
  Plus, CheckCircle2, Clock, Send, AlertTriangle, XCircle,
  Users, TrendingUp, Filter,
} from 'lucide-react';

const CATEGORIES = [
  'All Categories',
  'Immuno-Oncology & Cell Therapy',
  'Immuno-Oncology / Hematologic Malignancies',
  'Precision Oncology & Biomarkers',
  'GI Oncology',
  'GU Oncology',
  'Breast & Gynecologic Cancer',
  'Thoracic Oncology',
  'Hematologic Malignancies',
  'Radiation & Surgical Oncology',
  'Supportive Care & Digital Health',
  'Health Economics & RWE',
];

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: any }> = {
  'not-started':  { label: 'Not Started',  color: 'bg-slate-100 text-slate-600 border-slate-200',    icon: Clock },
  'in-progress':  { label: 'In Progress',  color: 'bg-blue-100 text-blue-700 border-blue-200',       icon: ChevronUp },
  'submitted':    { label: 'Submitted',    color: 'bg-amber-100 text-amber-700 border-amber-200',    icon: Send },
  'accepted':     { label: 'Accepted',     color: 'bg-green-100 text-green-700 border-green-200',    icon: CheckCircle2 },
  'rejected':     { label: 'Rejected',     color: 'bg-red-100 text-red-700 border-red-200',         icon: XCircle },
  'expired':      { label: 'Expired',      color: 'bg-slate-200 text-slate-500 border-slate-300',    icon: AlertTriangle },
};

const PRIORITY_CONFIG: Record<string, string> = {
  high:   'bg-red-100 text-red-700 border-red-200',
  medium: 'bg-amber-100 text-amber-700 border-amber-200',
  low:    'bg-slate-100 text-slate-500 border-slate-200',
};

const SUB_STATUS: Record<string, string> = {
  planning:  'bg-slate-100 text-slate-600',
  drafting:  'bg-blue-100 text-blue-700',
  review:    'bg-purple-100 text-purple-700',
  submitted: 'bg-amber-100 text-amber-700',
  revision:  'bg-orange-100 text-orange-700',
  accepted:  'bg-green-100 text-green-700',
  rejected:  'bg-red-100 text-red-700',
};

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, color: 'bg-slate-100 text-slate-600', icon: Clock };
  const Icon = cfg.icon;
  return (
    <Badge variant="outline" className={`text-[10px] gap-1 ${cfg.color}`}>
      <Icon className="h-2.5 w-2.5" />{cfg.label}
    </Badge>
  );
}

function AddSubmissionDialog({ cfpId, onClose }: { cfpId: number; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ manuscriptTitle: '', assignedTo: '', targetDate: '', notes: '', status: 'planning' });
  const mut = useMutation({
    mutationFn: (data: any) => fetch('/api/cfp/submissions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, cfpId }) }).then(r => r.json()),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['cfp-items'] }); onClose(); },
  });
  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>Track Submission</DialogTitle></DialogHeader>
      <div className="space-y-3 py-2">
        <div className="space-y-1"><Label className="text-xs">Manuscript Title</Label><Input value={form.manuscriptTitle} onChange={e => setForm(f => ({ ...f, manuscriptTitle: e.target.value }))} placeholder="Working title…" /></div>
        <div className="space-y-1"><Label className="text-xs">Assigned To</Label><Input value={form.assignedTo} onChange={e => setForm(f => ({ ...f, assignedTo: e.target.value }))} placeholder="Team member name" /></div>
        <div className="space-y-1"><Label className="text-xs">Target Date</Label><Input type="date" value={form.targetDate} onChange={e => setForm(f => ({ ...f, targetDate: e.target.value }))} /></div>
        <div className="space-y-1">
          <Label className="text-xs">Status</Label>
          <Select value={form.status} onValueChange={v => setForm(f => ({ ...f, status: v }))}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(SUB_STATUS).map(([v, _]) => <SelectItem key={v} value={v} className="capitalize">{v}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1"><Label className="text-xs">Notes</Label><Textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} /></div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={() => mut.mutate(form)} disabled={mut.isPending}>{mut.isPending ? 'Saving…' : 'Add Submission'}</Button>
      </DialogFooter>
    </DialogContent>
  );
}

function CfpRow({ item, onStatusChange }: { item: any; onStatusChange: (id: number, status: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [showAddSub, setShowAddSub] = useState(false);

  return (
    <>
      <div className="border border-slate-200 rounded-lg overflow-hidden mb-2 hover:border-slate-300 transition-colors">
        <div
          className="flex items-start gap-3 p-3 cursor-pointer"
          onClick={() => setExpanded(e => !e)}
        >
          <div className="text-[11px] font-mono text-slate-400 w-6 shrink-0 mt-0.5">{item.serialNo}</div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start gap-2 flex-wrap">
              <p className="text-[13px] font-semibold text-slate-800 leading-snug">{item.title}</p>
            </div>
            <div className="flex items-center gap-2 mt-1 flex-wrap">
              <span className="text-[11px] text-slate-500 italic">{item.journal}</span>
              {item.sourceUrl && (
                <a href={item.sourceUrl} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}
                  className="text-[10px] text-blue-600 hover:underline flex items-center gap-0.5">
                  <ExternalLink className="h-2.5 w-2.5" />Link
                </a>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="outline" className={`text-[10px] ${PRIORITY_CONFIG[item.priority ?? 'low']}`}>{item.priority ?? 'low'}</Badge>
            <StatusBadge status={item.status} />
            <div className="ml-1 text-slate-400">{expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</div>
          </div>
        </div>

        {expanded && (
          <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-3 space-y-3">
            {/* Status change */}
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs font-semibold text-slate-600">Update Status:</span>
              {Object.keys(STATUS_CONFIG).map(s => (
                <button key={s} onClick={() => onStatusChange(item.id, s)}
                  className={`text-[10px] px-2 py-0.5 rounded-full border transition-all ${item.status === s ? STATUS_CONFIG[s].color + ' font-bold' : 'bg-white text-slate-500 border-slate-200 hover:border-slate-400'}`}>
                  {STATUS_CONFIG[s].label}
                </button>
              ))}
            </div>

            {/* Submissions */}
            {item.submissions?.length > 0 && (
              <div>
                <p className="text-xs font-bold text-slate-600 mb-1.5">Submission Pipeline</p>
                <div className="space-y-1.5">
                  {item.submissions.map((sub: any) => (
                    <div key={sub.id} className="flex items-center gap-2 bg-white rounded border border-slate-200 px-3 py-2">
                      <Badge className={`text-[10px] ${SUB_STATUS[sub.status] ?? 'bg-slate-100'}`}>{sub.status}</Badge>
                      <div className="flex-1 min-w-0">
                        <span className="text-[11px] font-medium truncate block">{sub.manuscriptTitle || '(Untitled)'}</span>
                        {sub.assignedTo && <span className="text-[10px] text-slate-500">Assigned: {sub.assignedTo}</span>}
                      </div>
                      {sub.targetDate && <span className="text-[10px] text-slate-500 shrink-0">Due: {sub.targetDate}</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <Button size="sm" variant="outline" className="text-xs h-7" onClick={() => setShowAddSub(true)}>
              <Plus className="h-3 w-3 mr-1" />Track Submission
            </Button>
          </div>
        )}
      </div>

      <Dialog open={showAddSub} onOpenChange={o => !o && setShowAddSub(false)}>
        {showAddSub && <AddSubmissionDialog cfpId={item.id} onClose={() => setShowAddSub(false)} />}
      </Dialog>
    </>
  );
}

export default function CfpTracker() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All Categories');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['cfp-items'],
    queryFn: () => fetch('/api/cfp/items').then(r => r.json()),
  });
  const { data: dash } = useQuery({
    queryKey: ['cfp-dash'],
    queryFn: () => fetch('/api/cfp/dashboard').then(r => r.json()),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      fetch(`/api/cfp/items/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }).then(r => r.json()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cfp-items'] }),
  });

  const filtered = (items as any[]).filter((item: any) => {
    if (search && !item.title.toLowerCase().includes(search.toLowerCase()) && !item.journal.toLowerCase().includes(search.toLowerCase())) return false;
    if (category !== 'All Categories' && item.category !== category) return false;
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (priorityFilter !== 'all' && item.priority !== priorityFilter) return false;
    return true;
  });

  const byCategory = (items as any[]).reduce((acc: Record<string, any[]>, i: any) => {
    if (!acc[i.category]) acc[i.category] = [];
    acc[i.category].push(i);
    return acc;
  }, {});

  return (
    <MainLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <BookOpen className="h-8 w-8 text-indigo-600" />
            CFP Research Tracker
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage all {(items as any[]).length} oncology calls for papers — track submissions, assign team members, monitor pipeline.
          </p>
        </div>

        {/* Summary stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {Object.entries(STATUS_CONFIG).map(([status, cfg]) => {
            const count = (dash?.byStatus?.[status] ?? 0);
            const Icon = cfg.icon;
            return (
              <Card key={status} className={`cursor-pointer transition-all hover:shadow-sm ${statusFilter === status ? 'ring-2 ring-indigo-400' : ''}`}
                onClick={() => setStatusFilter(f => f === status ? 'all' : status)}>
                <CardContent className="p-3 text-center">
                  <Icon className={`h-4 w-4 mx-auto mb-1 ${cfg.color.split(' ')[1]}`} />
                  <div className="text-2xl font-bold">{count}</div>
                  <div className="text-[10px] text-muted-foreground mt-0.5">{cfg.label}</div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 items-center bg-card p-3 rounded-xl border border-border/50">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input className="pl-8 h-8 text-sm" placeholder="Search title or journal…" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="w-52 h-8 text-xs"><Filter className="h-3 w-3 mr-1" /><SelectValue /></SelectTrigger>
            <SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="w-32 h-8 text-xs"><SelectValue placeholder="Priority" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All Priority</SelectItem>
              <SelectItem value="high" className="text-xs">High</SelectItem>
              <SelectItem value="medium" className="text-xs">Medium</SelectItem>
              <SelectItem value="low" className="text-xs">Low</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground ml-auto">{filtered.length} of {(items as any[]).length} CFPs</span>
        </div>

        {/* Category view vs flat view */}
        {category === 'All Categories' && !search && statusFilter === 'all' && priorityFilter === 'all' ? (
          // Grouped by category
          <div className="space-y-6">
            {(Object.entries(byCategory) as [string, any[]][]).map(([cat, catItems]) => (
              <div key={cat}>
                <div className="flex items-center gap-2 mb-2">
                  <h2 className="text-sm font-bold text-slate-700">{cat}</h2>
                  <Badge variant="outline" className="text-[10px]">{catItems.length} CFPs</Badge>
                  <div className="flex gap-1">
                    {catItems.filter((i: any) => i.status === 'in-progress' || i.status === 'submitted').map((i: any) => (
                      <StatusBadge key={i.id} status={i.status} />
                    ))}
                  </div>
                </div>
                {catItems.map((item: any) => (
                  <CfpRow key={item.id} item={item} onStatusChange={(id, s) => updateStatus.mutate({ id, status: s })} />
                ))}
              </div>
            ))}
          </div>
        ) : (
          // Flat filtered list
          <div>
            {isLoading ? (
              <p className="text-muted-foreground italic text-sm py-8">Loading CFPs…</p>
            ) : filtered.length === 0 ? (
              <div className="text-center py-16 border-2 border-dashed rounded-xl text-muted-foreground">
                <BookOpen className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p>No CFPs match your filters.</p>
              </div>
            ) : (
              filtered.map((item: any) => (
                <CfpRow key={item.id} item={item} onStatusChange={(id, s) => updateStatus.mutate({ id, status: s })} />
              ))
            )}
          </div>
        )}
      </div>
    </MainLayout>
  );
}
