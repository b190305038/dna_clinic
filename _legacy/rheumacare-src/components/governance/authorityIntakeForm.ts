export type FieldKind = "string" | "number" | "datetime" | "enum" | "array" | "textarea";
export interface FieldDef { key: string; label: string; kind: FieldKind; required: boolean; options?: string[]; ref?: "CHARTER" | "METHOD" }

type Json = Record<string, unknown>;

export function humanLabel(key: string): string {
  const s = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().replace(/\bid\b/, "ID");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function resolve(prop: Json): Json {
  const alts = (prop.anyOf ?? prop.oneOf) as Json[] | undefined;
  if (Array.isArray(alts)) {
    const real = alts.find((a) => a.type !== "null");
    if (real) return { ...prop, ...real };
  }
  if (Array.isArray(prop.type)) {
    const t = (prop.type as string[]).find((x) => x !== "null");
    return { ...prop, type: t };
  }
  return prop;
}

const LONG = new Set(["scopeRules", "primaryBackupRules", "acceptanceRequirements", "revocationReplacementProcess", "authoritySource", "whoMayAppoint", "whoIndependentlyVerifies"]);

export function fieldsFromSchema(schema: Json | undefined): FieldDef[] {
  const props = (schema?.properties ?? {}) as Record<string, Json>;
  const required = new Set((schema?.required ?? []) as string[]);
  return Object.entries(props).map(([key, raw]) => {
    const p = resolve(raw);
    let kind: FieldKind = "string";
    if (Array.isArray(p.enum)) kind = "enum";
    else if (p.type === "array") kind = "array";
    else if (p.type === "number" || p.type === "integer") kind = "number";
    else if (p.format === "date-time") kind = "datetime";
    else if (LONG.has(key)) kind = "textarea";
    return {
      key, label: humanLabel(key), kind, required: required.has(key),
      options: kind === "enum" ? (p.enum as string[]) : undefined,
      ref: key === "rootAuthorityId" ? "CHARTER" : key === "methodId" ? "METHOD" : undefined,
    };
  });
}

export type FormValues = Record<string, string>;

export function toFormValues(fields: FieldDef[], payload: Json | undefined): FormValues {
  const v: FormValues = {};
  for (const f of fields) {
    const x = payload?.[f.key];
    if (x === undefined || x === null) v[f.key] = "";
    else if (f.kind === "array") v[f.key] = Array.isArray(x) ? x.join("\n") : String(x);
    else if (f.kind === "datetime") {
      const date = new Date(String(x));
      // datetime-local displays local time; never reinterpret stored UTC as local.
      v[f.key] = Number.isNaN(date.getTime()) ? String(x) :
        new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 23);
    }
    else v[f.key] = String(x);
  }
  return v;
}

// Blank optional fields are omitted; blank required fields are omitted too (drafts may be partial).
export function buildPayload(fields: FieldDef[], values: FormValues): Json {
  const out: Json = {};
  for (const f of fields) {
    const raw = (values[f.key] ?? "").trim();
    if (f.kind === "array") {
      const items = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      if (items.length) out[f.key] = items;
    } else if (!raw) continue;
    else if (f.kind === "number") { const n = Number(raw); out[f.key] = Number.isFinite(n) ? n : raw; }
    else if (f.kind === "datetime") { const d = new Date(raw); out[f.key] = Number.isNaN(d.getTime()) ? raw : d.toISOString(); }
    else out[f.key] = raw;
  }
  return out;
}

export function extractErrors(error: unknown): { message: string; fields: Record<string, string> } {
  const e = error as { message?: string; data?: unknown } | null;
  const data = (e?.data ?? {}) as Json;
  const fields: Record<string, string> = {};
  const list = (data.issues ?? data.errors ?? data.details) as unknown;
  if (Array.isArray(list)) {
    for (const i of list as Json[]) {
      const path = Array.isArray(i.path) ? String(i.path[i.path.length - 1] ?? "") : String(i.field ?? i.path ?? "");
      if (path) fields[path.replace(/^payload\./, "")] = String(i.message ?? "Invalid value");
    }
  } else if (list && typeof list === "object") {
    for (const [k, m] of Object.entries(list as Json)) fields[k] = Array.isArray(m) ? m.join(", ") : String(m);
  }
  const message = typeof data.error === "string" ? data.error : typeof data.message === "string" ? data.message : e?.message ?? "Request failed";
  return { message, fields };
}
