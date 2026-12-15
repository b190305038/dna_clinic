import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { getAssistantOutput, listAssistantOutputs, type AssistantOutput, type AssistantOutputPage, type AssistantOutputSummary, type ListAssistantOutputsParams } from '@workspace/api-client-react';
import { clinicalWorkflows } from '@/lib/clinical-workflow';

export type SavedAssistantOutput = AssistantOutput;

function savedPage(value: AssistantOutputPage): AssistantOutputPage {
  if (!value || !Array.isArray(value.items) || value.items.length > 100 ||
      !(value.nextCursor === null || (typeof value.nextCursor === 'string' && /^[1-9][0-9]{0,9}$/.test(value.nextCursor))) ||
      value.items.some(item => !Number.isInteger(item.id) || item.workflow !== 'workflow-suggest' ||
        typeof item.department !== 'string' || typeof item.reviewStatus !== 'string' ||
        !Number.isFinite(Date.parse(item.createdAt)) ||
        !(item.workflowLabel === null || typeof item.workflowLabel === 'string'))) {
    throw new Error('Invalid saved suggestions response');
  }
  return value;
}

function savedOutput(value: unknown): SavedAssistantOutput {
  if (!value || typeof value !== 'object') throw new Error('Invalid saved suggestion response');
  const output = value as SavedAssistantOutput;
  if (!Number.isInteger(output.id) || output.workflow !== 'workflow-suggest') throw new Error('Invalid saved suggestion response');
  const source = output.sourceContext;
  // Older records can contain incomplete or unsupported provenance. Display them
  // read-only rather than coercing an object into clinical context.
  return {
    ...output,
    department: typeof output.department === 'string' ? output.department : '',
    rawOutput: typeof output.rawOutput === 'string' ? output.rawOutput : '',
    sourceContext: {
      department: typeof source?.department === 'string' ? source.department : undefined,
      workflow: typeof source?.workflow === 'string' ? source.workflow : undefined,
      context: typeof source?.context === 'string' ? source.context : undefined,
    },
  };
}

/** Always re-read the selected record: list-time permissions and review can change. */
export function AssistantHistory({ onOpen }: { onOpen: (output: SavedAssistantOutput) => void }) {
  const [outputs, setOutputs] = useState<AssistantOutputSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | undefined>();
  const [department, setDepartment] = useState('');
  const [workflow, setWorkflow] = useState('');
  const [status, setStatus] = useState<NonNullable<ListAssistantOutputsParams['status']> | ''>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [opening, setOpening] = useState<number | null>(null);
  const version = useRef(0);

  useEffect(() => {
    const request = ++version.current;
    setLoading(true);
    setError('');
    if (!cursor) setOutputs([]);
    async function load() {
      try {
        const body = savedPage(await listAssistantOutputs({
          limit: 25, cursor, workflow: 'workflow-suggest',
          department: department || undefined, clinicalWorkflow: workflow || undefined, status: status || undefined,
        }, { cache: 'no-store' }));
        if (version.current === request) {
          setOutputs(previous => cursor ? [...previous, ...body.items.filter(item => !previous.some(old => old.id === item.id))] : body.items);
          setNextCursor(body.nextCursor);
        }
      } catch (err) {
        if (version.current === request) setError(err instanceof Error ? err.message : 'Unable to load saved suggestions');
      } finally {
        if (version.current === request) setLoading(false);
      }
    }
    void load();
    return () => { version.current += 1; };
  }, [retry, cursor, department, workflow, status]);

  function resetPage() {
    version.current += 1;
    setCursor(undefined);
    setNextCursor(null);
    setRetry(value => value + 1);
  }

  async function reopen(id: number) {
    const request = ++version.current;
    setOpening(id);
    setError('');
    try {
      const output = savedOutput(await getAssistantOutput(id, { cache: 'no-store' }));
      if (output.id !== id) throw new Error('Invalid saved suggestion response');
      if (version.current === request) onOpen(output);
    } catch (err) {
      if (version.current === request) setError(err instanceof Error ? err.message : 'Unable to reopen saved suggestion');
    } finally {
      if (version.current === request) setOpening(null);
    }
  }

  return (
    <section aria-label="Saved assistant suggestions" className="space-y-2 border-t pt-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Saved suggestions</h3>
        <Button size="sm" variant="outline" disabled={loading || opening !== null} onClick={resetPage}>Refresh history</Button>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <label>Department
          <input aria-label="History department" className="block w-32 rounded border p-1" placeholder="All authorized" value={department} disabled={opening !== null}
            onChange={event => { setDepartment(event.target.value); resetPage(); }} />
        </label>
        <label>Workflow
          <select aria-label="History workflow" className="block max-w-40 rounded border p-1" value={workflow} disabled={opening !== null}
            onChange={event => { setWorkflow(event.target.value); resetPage(); }}>
            <option value="">All workflows</option>
            {[...new Set([...Object.values(clinicalWorkflows), 'Clinical workflow'])].sort().map(label => <option key={label} value={label}>{label}</option>)}
          </select>
        </label>
        <label>Status
          <select aria-label="History status" className="block rounded border p-1" value={status} disabled={opening !== null}
            onChange={event => { setStatus(event.target.value as typeof status); resetPage(); }}>
            <option value="">All statuses</option>
            <option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option>
          </select>
        </label>
      </div>
      {loading && <p role="status" className="text-xs">Loading saved suggestions…</p>}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
      {!loading && !error && !outputs.length && <p className="text-xs">No saved assistant suggestions in your authorized departments.</p>}
      <ul className="max-h-48 space-y-2 overflow-y-auto">
        {outputs.map(output => (
          <li key={output.id} className="rounded border p-2 text-xs">
            <p className="font-semibold">{output.department} · {output.workflowLabel || output.workflow}</p>
            <p>#{output.id} · {new Date(output.createdAt).toLocaleString()} · {output.reviewStatus}</p>
            <Button size="sm" variant="outline" className="mt-1" disabled={loading || opening !== null} onClick={() => void reopen(output.id)}>
              {opening === output.id ? 'Opening…' : `Reopen suggestion #${output.id}`}
            </Button>
          </li>
        ))}
      </ul>
      {(nextCursor || (cursor && outputs.length > 0)) && <Button size="sm" variant="outline" disabled={opening !== null}
        aria-disabled={loading || !nextCursor}
        className="aria-disabled:opacity-50"
        onClick={() => {
          // Native disabled blurs a keyboard user's active button in Chromium.
          // Keep this control mounted/focusable through loading and exhaustion;
          // aria-disabled plus this guard prevents duplicate/terminal requests.
          if (loading || !nextCursor || opening !== null) return;
          if (cursor === nextCursor) setRetry(value => value + 1); else setCursor(nextCursor);
        }}>
        {loading ? 'Loading…' : nextCursor ? 'Load more suggestions' : 'All suggestions loaded'}
      </Button>}
    </section>
  );
}
