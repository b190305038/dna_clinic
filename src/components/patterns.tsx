// Shared page patterns (audit UX-03, UX-04, UX-06, UX-07, UX-08, UX-12).
//   StatusBadge — every workflow status in the shared colour language (lib/status.ts)
//   FilterBar   — search + tabs + filter pills + date range + "Clear filters", same layout on every list
//   DataTable   — sortable, paged table on tablet/desktop and a card list on phones
//   ActionBar / FormPage — long forms are full pages with the save buttons in a sticky bar at the bottom
// Rule for where records open: list → drawer for a quick look → full page for work. Modals are for confirmations
// and short forms (up to about six fields).
import { ArrowDown, ArrowUp, ChevronsUpDown, FilterX } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { statusMeta, type StatusDomain } from '@/lib/status';
import { cn } from '@/lib/utils';
import { Badge, Button, EmptyState, Input, PageHeader, Pagination, SearchInput } from './ui';

// ---------------- StatusBadge ----------------
export function StatusBadge({ domain, value, dot = true, label, className }: { domain: StatusDomain; value: string; dot?: boolean; label?: ReactNode; className?: string }) {
  const m = statusMeta(domain, value);
  return <Badge tone={m.tone} dot={dot} className={className}>{label ?? m.label}</Badge>;
}

// ---------------- FilterBar ----------------
export interface FilterBarProps {
  search?: { value: string; onChange: (v: string) => void; placeholder?: string };
  /** Status tabs or a view switch, shown first. */
  tabs?: ReactNode;
  /** Filter pills (FilterSelect) and other compact controls. */
  children?: ReactNode;
  dateRange?: { from: string; to: string; onChange: (from: string, to: string) => void; label?: string };
  /** Shows "Clear filters" while any filter is applied. */
  onClear?: () => void;
  active?: boolean;
  /** Right-aligned extra (result count, export button). */
  end?: ReactNode;
  className?: string;
}

export function FilterBar({ search, tabs, children, dateRange, onClear, active, end, className }: FilterBarProps) {
  return (
    <div role="search" className={cn('flex flex-wrap items-center gap-2.5 border-b border-line p-3 sm:gap-3 sm:p-4', className)}>
      {tabs && <div className="w-full min-w-0 sm:w-auto">{tabs}</div>}
      {search && <SearchInput className="w-full min-w-0 sm:w-auto sm:min-w-[220px] sm:flex-1" value={search.value} onChange={search.onChange} placeholder={search.placeholder} />}
      {children}
      {dateRange && (
        <div className="flex w-full items-center gap-1.5 text-xs text-muted sm:w-auto" aria-label={dateRange.label ?? 'Date range'}>
          <Input type="date" className="h-9 min-w-0 flex-1 sm:w-36 sm:flex-none" value={dateRange.from} max={dateRange.to || undefined} onChange={(e) => dateRange.onChange(e.target.value, dateRange.to)} aria-label="From date" />
          <span aria-hidden>–</span>
          <Input type="date" className="h-9 min-w-0 flex-1 sm:w-36 sm:flex-none" value={dateRange.to} min={dateRange.from || undefined} onChange={(e) => dateRange.onChange(dateRange.from, e.target.value)} aria-label="To date" />
        </div>
      )}
      {onClear && active && <Button size="sm" variant="ghost" icon={<FilterX />} onClick={onClear}>Clear filters</Button>}
      {end && <div className="ml-auto flex items-center gap-2">{end}</div>}
    </div>
  );
}

// ---------------- DataTable ----------------
export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Makes the column sortable. */
  sortValue?: (row: T) => string | number;
  align?: 'left' | 'right';
  className?: string;
  /** Phone card layout: 'primary' = card title area, 'meta' = labelled line (default), 'hide' = not on phones. */
  mobile?: 'primary' | 'meta' | 'hide';
  /** Label on the phone card when `header` is not plain text. */
  label?: string;
}

export interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** Per-row actions (menu, buttons); clicks do not open the row. */
  actions?: (row: T) => ReactNode;
  pageSize?: number;
  /** Back to page 1 whenever this changes (pass the filter values). */
  resetKey?: unknown;
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  empty?: ReactNode;
  /** Accessible name of the table. */
  label?: string;
  rowClassName?: (row: T) => string | undefined;
}

export function DataTable<T>({ rows, columns, rowKey, onRowClick, actions, pageSize = 20, resetKey, defaultSort, empty, label, rowClassName }: DataTableProps<T>) {
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | undefined>(defaultSort);
  const [page, setPage] = useState(1);
  const resetSig = JSON.stringify(resetKey ?? null);
  useEffect(() => setPage(1), [resetSig]);

  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const f = col.sortValue;
    const dir = sort!.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = f(a), y = f(b);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
    });
  }, [rows, columns, sort]);

  const pages = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const cur = Math.min(page, pages);
  const shown = pageSize ? sorted.slice((cur - 1) * pageSize, cur * pageSize) : sorted;
  const toggle = (key: string) => setSort((s) => (s?.key === key ? (s.dir === 'asc' ? { key, dir: 'desc' } : undefined) : { key, dir: 'asc' }));

  if (!rows.length) return <>{empty ?? <EmptyState title="Nothing to show" description="No records match the current filters." />}</>;

  const primary = columns.filter((c) => c.mobile === 'primary');
  const meta = columns.filter((c) => !c.mobile || c.mobile === 'meta');
  const open = (r: T) => onRowClick?.(r);

  return (
    <div>
      {/* tablet & desktop: table */}
      <div className="relative hidden overflow-x-auto scroll-thin md:block">
        <table aria-label={label} className="w-full text-left text-sm [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-2.5">
          <thead className="border-b border-line bg-slate-50/70">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined} className={cn('text-caption font-semibold tracking-wide text-muted uppercase', c.align === 'right' && 'text-right', c.className)}>
                  {c.sortValue ? (
                    <button type="button" onClick={() => toggle(c.key)} className={cn('inline-flex items-center gap-1 uppercase hover:text-ink', sort?.key === c.key && 'text-ink')}>
                      {c.header}
                      {sort?.key === c.key ? (sort.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ChevronsUpDown className="size-3 opacity-40" />}
                    </button>
                  ) : c.header}
                </th>
              ))}
              {actions && <th className="w-12"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={rowKey(r)} className={cn('border-b border-line/60 last:border-0 hover:bg-slate-50/60', onRowClick && 'cursor-pointer', rowClassName?.(r))} onClick={onRowClick ? () => open(r) : undefined}>
                {columns.map((c) => <td key={c.key} className={cn(c.align === 'right' && 'text-right', c.className)}>{c.cell(r)}</td>)}
                {actions && <td onClick={(e) => e.stopPropagation()}>{actions(r)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* phones: cards */}
      <ul aria-label={label} className="divide-y divide-line md:hidden">
        {shown.map((r) => (
          <li key={rowKey(r)} className={cn('flex gap-2 px-4 py-3', rowClassName?.(r))}>
            <div
              className={cn('min-w-0 flex-1', onRowClick && 'cursor-pointer')}
              role={onRowClick ? 'button' : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={onRowClick ? () => open(r) : undefined}
              onKeyDown={onRowClick ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open(r)) : undefined}
            >
              {primary.length > 0 && <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">{primary.map((c) => <div key={c.key} className="min-w-0">{c.cell(r)}</div>)}</div>}
              {meta.length > 0 && (
                <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                  {meta.map((c) => (
                    <div key={c.key} className="contents">
                      <dt className="text-muted">{c.label ?? (typeof c.header === 'string' ? c.header : c.key)}</dt>
                      <dd className="min-w-0 text-ink">{c.cell(r)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
            {actions && <div className="shrink-0">{actions(r)}</div>}
          </li>
        ))}
      </ul>

      {pageSize > 0 && <Pagination page={cur} pageSize={pageSize} total={sorted.length} onPage={setPage} />}
    </div>
  );
}

// ---------------- ActionBar / FormPage ----------------
/** Sticky bottom bar for the save / cancel buttons of a full-page form. */
export function ActionBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('sticky bottom-0 z-10 -mx-4 mt-5 flex flex-wrap items-center gap-3 border-t border-line bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8', className)}>
      {children}
    </div>
  );
}

/** Full-page form: header, form body, sticky action bar. */
export function FormPage({ title, subtitle, breadcrumb, headerActions, actions, children }: { title: ReactNode; subtitle?: ReactNode; breadcrumb?: ReactNode; headerActions?: ReactNode; actions: ReactNode; children: ReactNode }) {
  return (
    <div>
      <PageHeader title={title} subtitle={subtitle} breadcrumb={breadcrumb} actions={headerActions} />
      {children}
      <ActionBar>{actions}</ActionBar>
    </div>
  );
}
