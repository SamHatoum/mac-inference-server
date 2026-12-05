// Local extension: a small JSON Schema checker for the Structured tab.
// Covers the keywords structured-output schemas use (type, properties,
// required, additionalProperties, items, enum, const, anyOf/oneOf, min/max
// bounds, $ref to #/$defs or #/definitions). Not a full validator.

type Schema = Record<string, unknown> | boolean;

function typeOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

function typeMatches(want: string, got: string): boolean {
  return want === got || (want === "number" && got === "integer");
}

export function checkSchema(value: unknown, schema: Schema, root: Schema = schema, path = "$"): string[] {
  if (schema === true || schema === undefined) return [];
  if (schema === false) return [`${path}: not allowed`];
  const s = schema as Record<string, unknown>;
  const errors: string[] = [];

  if (typeof s.$ref === "string") {
    const m = /^#\/(\$defs|definitions)\/(.+)$/.exec(s.$ref);
    const target = m ? ((root as Record<string, Record<string, Schema>>)[m[1]]?.[m[2]]) : undefined;
    if (target === undefined) return [`${path}: unresolved $ref ${s.$ref}`];
    return checkSchema(value, target, root, path);
  }
  for (const key of ["anyOf", "oneOf"] as const) {
    if (Array.isArray(s[key])) {
      const passing = (s[key] as Schema[]).filter((sub) => checkSchema(value, sub, root, path).length === 0).length;
      if (key === "anyOf" && passing === 0) errors.push(`${path}: matches none of anyOf`);
      if (key === "oneOf" && passing !== 1) errors.push(`${path}: matches ${passing} of oneOf (needs exactly 1)`);
    }
  }
  if (Array.isArray(s.allOf)) for (const sub of s.allOf as Schema[]) errors.push(...checkSchema(value, sub, root, path));

  const got = typeOf(value);
  if (s.type !== undefined) {
    const types = Array.isArray(s.type) ? (s.type as string[]) : [s.type as string];
    if (!types.some((t) => typeMatches(t, got))) return [...errors, `${path}: expected ${types.join(" | ")}, got ${got}`];
  }
  if (Array.isArray(s.enum) && !s.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
    errors.push(`${path}: ${JSON.stringify(value)} is not one of ${JSON.stringify(s.enum)}`);
  }
  if ("const" in s && JSON.stringify(s.const) !== JSON.stringify(value)) errors.push(`${path}: must equal ${JSON.stringify(s.const)}`);

  if (got === "object") {
    const obj = value as Record<string, unknown>;
    const props = (s.properties ?? {}) as Record<string, Schema>;
    for (const r of (s.required ?? []) as string[]) if (!(r in obj)) errors.push(`${path}: missing required "${r}"`);
    for (const [k, v] of Object.entries(obj)) {
      if (k in props) errors.push(...checkSchema(v, props[k], root, `${path}.${k}`));
      else if (s.additionalProperties === false) errors.push(`${path}: unexpected property "${k}"`);
      else if (typeof s.additionalProperties === "object") errors.push(...checkSchema(v, s.additionalProperties as Schema, root, `${path}.${k}`));
    }
  } else if (got === "array") {
    const arr = value as unknown[];
    if (typeof s.minItems === "number" && arr.length < s.minItems) errors.push(`${path}: fewer than ${s.minItems} items`);
    if (typeof s.maxItems === "number" && arr.length > s.maxItems) errors.push(`${path}: more than ${s.maxItems} items`);
    if (s.items && typeof s.items === "object") arr.forEach((v, i) => errors.push(...checkSchema(v, s.items as Schema, root, `${path}[${i}]`)));
  } else if (got === "string") {
    const str = value as string;
    if (typeof s.minLength === "number" && str.length < s.minLength) errors.push(`${path}: shorter than ${s.minLength}`);
    if (typeof s.maxLength === "number" && str.length > s.maxLength) errors.push(`${path}: longer than ${s.maxLength}`);
    if (typeof s.pattern === "string") {
      try {
        if (!new RegExp(s.pattern).test(str)) errors.push(`${path}: does not match /${s.pattern}/`);
      } catch {
        /* ignore bad patterns */
      }
    }
  } else if (got === "number" || got === "integer") {
    const n = value as number;
    if (typeof s.minimum === "number" && n < s.minimum) errors.push(`${path}: below minimum ${s.minimum}`);
    if (typeof s.maximum === "number" && n > s.maximum) errors.push(`${path}: above maximum ${s.maximum}`);
  }
  return errors;
}

/** Pull the JSON value out of model output, tolerating ```json fences. */
export function extractJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(trimmed);
  const candidate = fenced ? fenced[1] : trimmed;
  try {
    return { ok: true, value: JSON.parse(candidate) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Invalid JSON" };
  }
}
