import React, { useState, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ChevronLeft, ChevronRight, Download, Search, Shield, Activity, Users, AlertTriangle } from 'lucide-react';
import { format } from 'date-fns';

interface AuditLog {
  id: number;
  userId: number;
  userName: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE' | 'VIEW' | 'LOGIN' | 'LOGOUT' | 'REVIEW';
  resource: string;
  resourceId?: number;
  resourceLabel?: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
  changes?: unknown;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
}

interface SummaryItem {
  action?: string;
  resource?: string;
  count: number;
}

class AuditLogsRequestError extends Error {
  constructor(public readonly status: number) {
    super(`Unable to load audit logs (${status})`);
    this.name = 'AuditLogsRequestError';
  }
}

async function fetchAuditData(url: string): Promise<unknown> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new AuditLogsRequestError(response.status);
  }

  return response.json() as Promise<unknown>;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null
    ? value as Record<string, unknown>
    : undefined;
}

function getSummaryItems(value: unknown): SummaryItem[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    const record = asRecord(item);
    if (!record || typeof record.count !== 'number') return [];

    return [{
      action: typeof record.action === 'string' ? record.action : undefined,
      resource: typeof record.resource === 'string' ? record.resource : undefined,
      count: record.count,
    }];
  });
}

const actionColors = {
  CREATE: 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300',
  UPDATE: 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300',
  DELETE: 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300',
  VIEW: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
  LOGIN: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-300',
  LOGOUT: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300',
  REVIEW: 'bg-violet-100 text-violet-700 dark:bg-violet-900 dark:text-violet-300',
};

const severityColors = {
  info: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300',
  warning: 'bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300',
  critical: 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300',
};

export default function AuditLogs() {
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [resourceFilter, setResourceFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const itemsPerPage = 25;

  const {
    data: logsData,
    error: logsError,
    refetch: refetchLogs,
  } = useQuery<unknown, Error>({
    queryKey: ['audit-logs'],
    queryFn: () => fetchAuditData('/api/audit-logs'),
  });

  const {
    data: summaryData,
    error: summaryError,
    refetch: refetchSummary,
  } = useQuery<unknown, Error>({
    queryKey: ['audit-logs', 'summary'],
    queryFn: () => fetchAuditData('/api/audit-logs/summary'),
  });

  const logs = Array.isArray(logsData) ? logsData as AuditLog[] : [];
  const summary = asRecord(summaryData);
  const byAction = getSummaryItems(summary?.byAction);
  const byResource = getSummaryItems(summary?.byResource);
  const totalEvents = typeof summary?.totalEvents === 'number' ? summary.totalEvents : 0;
  const criticalEvents = Array.isArray(summary?.criticalEvents)
    ? summary.criticalEvents.length
    : typeof summary?.criticalEvents === 'number'
      ? summary.criticalEvents
      : 0;
  const queryError = logsError ?? summaryError;
  const administratorAccessRequired =
    (logsError instanceof AuditLogsRequestError && logsError.status === 403) ||
    (summaryError instanceof AuditLogsRequestError && summaryError.status === 403);

  const uniqueResources = useMemo(() => {
    const resources = new Set(logs.map(log => log.resource));
    return Array.from(resources).sort();
  }, [logs]);

  const filteredLogs = useMemo(() => {
    return logs.filter(log => {
      const matchesSearch = searchQuery === '' || 
        log.userName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        log.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
        log.resource.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesAction = actionFilter === 'all' || log.action === actionFilter;
      const matchesResource = resourceFilter === 'all' || log.resource === resourceFilter;
      const matchesSeverity = severityFilter === 'all' || log.severity === severityFilter;
      
      const matchesDateFrom = !dateFrom || new Date(log.createdAt) >= new Date(dateFrom);
      const matchesDateTo = !dateTo || new Date(log.createdAt) <= new Date(dateTo);
      
      return matchesSearch && matchesAction && matchesResource && matchesSeverity && matchesDateFrom && matchesDateTo;
    });
  }, [logs, searchQuery, actionFilter, resourceFilter, severityFilter, dateFrom, dateTo]);

  const paginatedLogs = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredLogs.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredLogs, currentPage]);

  const totalPages = Math.ceil(filteredLogs.length / itemsPerPage);

  const exportToCsv = () => {
    const headers = ['Timestamp', 'User', 'Action', 'Resource', 'Resource Label', 'Description', 'Severity'];
    const rows = filteredLogs.map(log => [
      log.createdAt,
      log.userName,
      log.action,
      log.resource,
      log.resourceLabel || '',
      log.description,
      log.severity,
    ]);
    
    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');
    
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `audit-logs-${format(new Date(), 'yyyy-MM-dd')}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  if (queryError) {
    return (
      <MainLayout>
        <div className="space-y-4 animate-in fade-in">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Audit Log</h1>
            <p className="text-muted-foreground mt-1">Complete record of all system actions</p>
          </div>
          <Card>
            <CardContent className="flex items-center gap-3 py-5">
              <Shield className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {administratorAccessRequired
                    ? 'Administrator access required'
                    : 'Unable to load audit logs'}
                </p>
                <p className="text-sm text-muted-foreground">
                  {administratorAccessRequired
                    ? 'Sign in with an administrator account to view this page.'
                    : 'The audit log service could not be reached. Please try again.'}
                </p>
              </div>
              {!administratorAccessRequired && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void Promise.all([refetchLogs(), refetchSummary()])}
                >
                  Retry
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="space-y-6 animate-in fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Audit Log</h1>
            <p className="text-muted-foreground mt-1">Complete record of all system actions</p>
          </div>
          <Button onClick={exportToCsv}>
            <Download className="mr-2 h-4 w-4" />
            Export CSV
          </Button>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Events</CardTitle>
              <Activity className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{totalEvents}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Top Actions</CardTitle>
              <Shield className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xs space-y-1">
                {byAction.slice(0, 3).map((item, i) => (
                  <div key={i} className="flex justify-between">
                    <span className="text-muted-foreground">{item.action}</span>
                    <span className="font-medium">{item.count}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Top Resources</CardTitle>
              <Users className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xs space-y-1">
                {byResource.slice(0, 3).map((item, i) => (
                  <div key={i} className="flex justify-between">
                    <span className="text-muted-foreground">{item.resource}</span>
                    <span className="font-medium">{item.count}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Critical Events</CardTitle>
              <AlertTriangle className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-red-600">{criticalEvents}</div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardContent className="pt-6">
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search logs..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>

                <Select value={actionFilter} onValueChange={setActionFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="Action" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Actions</SelectItem>
                    <SelectItem value="CREATE">CREATE</SelectItem>
                    <SelectItem value="UPDATE">UPDATE</SelectItem>
                    <SelectItem value="DELETE">DELETE</SelectItem>
                    <SelectItem value="VIEW">VIEW</SelectItem>
                    <SelectItem value="LOGIN">LOGIN</SelectItem>
                    <SelectItem value="LOGOUT">LOGOUT</SelectItem>
                    <SelectItem value="REVIEW">REVIEW</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={resourceFilter} onValueChange={setResourceFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="Resource" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Resources</SelectItem>
                    {uniqueResources.map(resource => (
                      <SelectItem key={resource} value={resource}>{resource}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={severityFilter} onValueChange={setSeverityFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="Severity" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Severities</SelectItem>
                    <SelectItem value="info">Info</SelectItem>
                    <SelectItem value="warning">Warning</SelectItem>
                    <SelectItem value="critical">Critical</SelectItem>
                  </SelectContent>
                </Select>

                <div className="flex gap-2">
                  <Input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    placeholder="From"
                  />
                  <Input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    placeholder="To"
                  />
                </div>
              </div>

              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>User</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Resource</TableHead>
                      <TableHead>Resource Label</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Severity</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedLogs.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                          No audit logs found matching your filters
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedLogs.map((log) => (
                        <React.Fragment key={log.id}>
                          <TableRow
                            className="cursor-pointer hover:bg-muted/50"
                            onClick={() => setExpandedRow(expandedRow === log.id ? null : log.id)}
                          >
                            <TableCell className="font-mono text-xs">
                              {format(new Date(log.createdAt), 'MMM dd, yyyy HH:mm:ss')}
                            </TableCell>
                            <TableCell className="font-medium">{log.userName}</TableCell>
                            <TableCell>
                              <Badge className={actionColors[log.action]}>{log.action}</Badge>
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline">{log.resource}</Badge>
                            </TableCell>
                            <TableCell className="text-sm text-muted-foreground">
                              {log.resourceLabel || '-'}
                            </TableCell>
                            <TableCell className="text-sm">{log.description}</TableCell>
                            <TableCell>
                              <Badge className={severityColors[log.severity]}>{log.severity}</Badge>
                            </TableCell>
                          </TableRow>
                          {expandedRow === log.id && Boolean(log.changes) && (
                            <TableRow>
                              <TableCell colSpan={7} className="bg-muted/30">
                                <div className="p-4">
                                  <p className="text-sm font-semibold mb-2">Changes:</p>
                                  <pre className="text-xs bg-background p-3 rounded border overflow-x-auto">
                                    {JSON.stringify(log.changes, null, 2)}
                                  </pre>
                                </div>
                              </TableCell>
                            </TableRow>
                          )}
                        </React.Fragment>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    Showing {((currentPage - 1) * itemsPerPage) + 1} to {Math.min(currentPage * itemsPerPage, filteredLogs.length)} of {filteredLogs.length} results
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                    >
                      <ChevronLeft className="h-4 w-4 mr-1" />
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                    >
                      Next
                      <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
