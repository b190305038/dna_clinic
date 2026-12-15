import { cn } from '@/lib/utils';

export type JsonSchema = {
  properties?: Record<string, SchemaProp>;
  required?: string[];
  additionalProperties?: boolean;
  [k: string]: unknown;
};
export type SchemaProp = {
  type?: string | string[];
  enum?: unknown[];
  description?: string;
  title?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  [k: string]: unknown;
};
export type FieldKind = 'string' | 'number' | 'integer' | 'boolean' | 'enum' | 'json';

export function propKind(p: SchemaProp): FieldKind {
  if (Array.isArray(p.enum) && p.enum.every((e) => typeof e === 'string')) return 'enum';
  const t = Array.isArray(p.type) ? p.type.find((x) => x !== 'null') : p.type;
  if (t === 'string' || t === 'number' || t === 'integer' || t === 'boolean') return t;
  return 'json';
}
const jsonType = (p: SchemaProp) => (Array.isArray(p.type) ? p.type.find((x) => x !== 'null') : p.type);

export function schemaEntries(schema: JsonSchema | undefined): [string, SchemaProp][] {
  return Object.entries(schema?.properties ?? {}).map(([name, p]) => {
    // Zod emits nullable scalars as anyOf rather than type: [scalar, null].
    // Render these as ordinary scalar inputs, not a raw JSON string editor.
    const options = p.anyOf;
    if (Array.isArray(options) && options.length === 2 && options.some((o) => o?.type === 'null')) {
      const scalar = options.find((o) => o?.type !== 'null') as SchemaProp | undefined;
      if (scalar && typeof scalar.type === 'string') return [name, { ...p, ...scalar, type: [scalar.type, 'null'] }];
    }
    return [name, p];
  });
}

export function valuesFromPayload(schema: JsonSchema | undefined, payload: Record<string, unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, p] of schemaEntries(schema)) {
    const v = payload?.[name];
    if (v === undefined || v === null) out[name] = '';
    else out[name] = propKind(p) === 'json' ? JSON.stringify(v, null, 2) : String(v);
  }
  return out;
}

export function validateFields(schema: JsonSchema | undefined, values: Record<string, string>) {
  const errors: Record<string, string> = {};
  const payload: Record<string, unknown> = {};
  const required = schema?.required ?? [];
  for (const [name, p] of schemaEntries(schema)) {
    const raw = values[name] ?? '';
    const kind = propKind(p);
    if (!raw.trim()) {
      if (required.includes(name)) errors[name] = 'Required';
      continue;
    }
    if (kind === 'string') {
      if (p.minLength && raw.length < p.minLength) errors[name] = `At least ${p.minLength} characters`;
      else if (p.maxLength && raw.length > p.maxLength) errors[name] = `At most ${p.maxLength} characters`;
      else payload[name] = raw;
    } else if (kind === 'enum') {
      if (!(p.enum as unknown[]).includes(raw)) errors[name] = 'Choose one of the listed values';
      else payload[name] = raw;
    } else if (kind === 'number' || kind === 'integer') {
      const n = Number(raw);
      if (!Number.isFinite(n)) errors[name] = 'Must be a number';
      else if (kind === 'integer' && !Number.isInteger(n)) errors[name] = 'Must be a whole number';
      else if (p.minimum !== undefined && n < p.minimum) errors[name] = `Minimum ${p.minimum}`;
      else if (p.maximum !== undefined && n > p.maximum) errors[name] = `Maximum ${p.maximum}`;
      else payload[name] = n;
    } else if (kind === 'boolean') {
      if (raw !== 'true' && raw !== 'false') errors[name] = 'Choose true or false';
      else payload[name] = raw === 'true';
    } else {
      try {
        const parsed = JSON.parse(raw);
        const t = jsonType(p);
        if (t === 'array' && !Array.isArray(parsed)) errors[name] = 'Must be a JSON array [ ... ]';
        else if (t === 'object' && (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))) errors[name] = 'Must be a JSON object { ... }';
        else payload[name] = parsed;
      } catch (e) {
        errors[name] = `Invalid JSON: ${(e as Error).message}`;
      }
    }
  }
  return { errors, payload };
}

export function validatePayloadObject(schema: JsonSchema | undefined, text: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch (e) { return { error: `Invalid JSON: ${(e as Error).message}`, payload: null }; }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return { error: 'Payload must be a JSON object', payload: null };
  const obj = parsed as Record<string, unknown>;
  const missing = (schema?.required ?? []).filter((k) => obj[k] === undefined || obj[k] === null || obj[k] === '');
  if (missing.length) return { error: `Missing required: ${missing.join(', ')}`, payload: null };
  if (schema?.additionalProperties === false) {
    const extra = Object.keys(obj).filter((k) => !(k in (schema.properties ?? {})));
    if (extra.length) return { error: `Not in schema: ${extra.join(', ')}`, payload: null };
  }
  return { error: null, payload: obj };
}

const inputCls = 'w-full rounded-md border bg-card px-2.5 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70';

export function SchemaFields({ schema, values, errors, onChange, disabled, locked = [] }: {
  locked?: string[];
  schema: JsonSchema | undefined; values: Record<string, string>; errors: Record<string, string>;
  onChange: (name: string, v: string) => void; disabled: boolean;
}) {
  const required = schema?.required ?? [];
  const entries = schemaEntries(schema);
  if (!entries.length) return <p className="text-sm text-muted-foreground" data-testid="text-schema-empty">This template declares no named fields. Use the payload JSON editor.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {entries.map(([name, p]) => {
        const kind = propKind(p);
        const id = `sf-${name}`;
        const err = errors[name];
        const common = { id, disabled: disabled || locked.includes(name), 'aria-invalid': !!err, 'aria-describedby': err ? `${id}-err` : undefined, 'data-testid': `input-field-${name}` };
        return (
          <div key={name} className={cn('space-y-1', kind === 'json' && 'md:col-span-2')}>
            <label htmlFor={id} className="flex items-baseline gap-2 text-xs font-semibold text-foreground">
              <span>{p.title ?? name}</span>
              {required.includes(name) ? <span className="text-[10px] font-bold uppercase text-amber-800">required</span> : <span className="text-[10px] uppercase text-muted-foreground">optional</span>}
              <span className="font-mono text-[10px] font-normal text-muted-foreground">{kind === 'json' ? `JSON ${jsonType(p) ?? 'value'}` : kind}</span>
            </label>
            {kind === 'json' ? (
              <textarea {...common} rows={5} spellCheck={false} className={cn(inputCls, 'font-mono text-xs')} value={values[name] ?? ''} onChange={(e) => onChange(name, e.target.value)} />
            ) : kind === 'enum' || kind === 'boolean' ? (
              <select {...common} className={inputCls} value={values[name] ?? ''} onChange={(e) => onChange(name, e.target.value)}>
                <option value="">Not set</option>
                {(kind === 'boolean' ? ['true', 'false'] : (p.enum as string[])).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : (
              <input {...common} type="text" inputMode={kind === 'string' ? undefined : 'decimal'} className={inputCls} value={values[name] ?? ''} onChange={(e) => onChange(name, e.target.value)} />
            )}
            {p.description && <p className="text-[11px] text-muted-foreground">{p.description}</p>}
            {err && <p id={`${id}-err`} role="alert" data-testid={`error-field-${name}`} className="text-xs font-medium text-red-800">{err}</p>}
          </div>
        );
      })}
    </div>
  );
}
