// Helpers over the bundled OpenAPI spec (scripts/bundle-spec.mjs). The mock
// backend uses it to (1) recognise endpoints, (2) know whether a response is a
// list or an object and (3) fill any missing required fields so screens that
// rely on the API contract always receive well-formed data.
import specJson from './openapi.json';

type Schema = Record<string, any>;
const spec = specJson as { paths: Record<string, any>; defs: Record<string, any> };

export function deref(node: Schema | undefined, guard = 0): Schema | undefined {
  let current = node;
  while (current && typeof current.$ref === 'string' && guard++ < 40) current = spec.defs[current.$ref];
  return current;
}

type Compiled = { pattern: RegExp; params: string[]; item: any; template: string };
const compiled: Compiled[] = Object.entries(spec.paths).map(([template, item]) => {
  const params: string[] = [];
  const source = template.replace(/\{([^}]+)\}/g, (_m, name) => {
    params.push(name);
    return '([^/]+)';
  });
  return { pattern: new RegExp(`^${source}$`), params, item, template };
})
  // Literal segments first so /tasks/pipeline beats /tasks/{id}.
  .sort((a, b) => a.params.length - b.params.length);

export type SpecMatch = { template: string; params: Record<string, string>; responseSchema?: Schema };

export function matchSpec(method: string, path: string): SpecMatch | null {
  for (const entry of compiled) {
    const m = entry.pattern.exec(path);
    if (!m) continue;
    const item = deref(entry.item) ?? {};
    const op = deref(item[method.toLowerCase()]);
    if (!op) continue;
    const params = Object.fromEntries(entry.params.map((name, i) => [name, decodeURIComponent(m[i + 1])]));
    const responses = op.responses ?? {};
    const ok = deref(responses['200'] ?? responses['201'] ?? responses['202']);
    const responseSchema = ok?.content?.['application/json']?.schema;
    return { template: entry.template, params, responseSchema };
  }
  return null;
}

export function isArraySchema(schema?: Schema) {
  const s = deref(schema);
  return s?.type === 'array';
}

function mergeAllOf(schema: Schema): Schema {
  if (!schema.allOf) return schema;
  const merged: Schema = { type: 'object', properties: {}, required: [] };
  for (const part of schema.allOf) {
    const p = mergeAllOf(deref(part) ?? {});
    Object.assign(merged.properties, p.properties ?? {});
    merged.required.push(...(p.required ?? []));
  }
  return { ...schema, ...merged, allOf: undefined };
}

const today = () => new Date().toISOString().slice(0, 10);

/** Builds a minimal valid value for a schema (required fields only). */
export function example(schema?: Schema, depth = 0): any {
  let s = deref(schema);
  if (!s || depth > 8) return null;
  s = mergeAllOf(s);
  if (s.oneOf || s.anyOf) return example((s.oneOf ?? s.anyOf)[0], depth + 1);
  if (s.const !== undefined) return s.const;
  if (s.default !== undefined) return s.default;
  if (Array.isArray(s.enum)) return s.enum[0];
  const type = Array.isArray(s.type) ? s.type.find((t: string) => t !== 'null') : s.type;
  switch (type) {
    case 'array':
      return s.minItems ? Array.from({ length: s.minItems }, () => example(s.items, depth + 1)) : [];
    case 'string':
      if (s.format === 'date-time') return new Date().toISOString();
      if (s.format === 'date') return today();
      return s.minLength ? 'Not recorded' : '';
    case 'integer':
    case 'number':
      return s.minimum ?? 0;
    case 'boolean':
      return false;
    case 'object':
    default: {
      if (!s.properties) return {};
      const out: Record<string, any> = {};
      for (const key of s.required ?? []) out[key] = example(s.properties[key], depth + 1);
      return out;
    }
  }
}

/** Adds any missing required fields (recursively) so data matches the contract. */
export function conform(value: any, schema?: Schema, depth = 0): any {
  let s = deref(schema);
  if (!s || depth > 8 || value == null) return value;
  s = mergeAllOf(s);
  if (s.oneOf || s.anyOf) return value;
  if (Array.isArray(value)) return s.type === 'array' ? value.map((v) => conform(v, s!.items, depth + 1)) : value;
  if (typeof value !== 'object' || !s.properties) return value;
  const out = { ...value };
  for (const key of s.required ?? []) {
    if (out[key] === undefined) out[key] = example(s.properties[key], depth + 1);
  }
  for (const [key, prop] of Object.entries<Schema>(s.properties)) {
    if (out[key] != null && typeof out[key] === 'object') out[key] = conform(out[key], prop, depth + 1);
  }
  return out;
}
