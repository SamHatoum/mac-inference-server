// Local extension: a field list <-> JSON Schema mapping for the visual schema
// and tool editors in the Chat controls (in the spirit of Google AI Studio's
// structured-output editor). The JSON text stays the source of truth; the
// field view is offered only for schemas it can show without losing anything.

export type ScalarType = "string" | "number" | "integer" | "boolean" | "enum";
export type FieldType = ScalarType | "object" | "array";
export type ItemType = ScalarType | "object";

export interface Field {
  id: string;
  name: string;
  type: FieldType;
  description: string;
  required: boolean;
  /** Choices for "enum", or for an array whose items are "enum". */
  options: string[];
  /** Item type when type is "array". */
  itemType: ItemType;
  /** Sub-fields of an "object", or of an array of objects. */
  children: Field[];
}

export const TYPE_LABELS: Record<FieldType, string> = {
  string: "Text",
  number: "Number",
  integer: "Whole number",
  boolean: "Yes / no",
  enum: "One of…",
  object: "Group of fields",
  array: "List of…",
};
export const ITEM_LABELS: Record<ItemType, string> = {
  string: "text",
  number: "numbers",
  integer: "whole numbers",
  boolean: "yes / no",
  enum: "choices",
  object: "groups",
};

let seq = 0;
export function newField(partial: Partial<Field> = {}): Field {
  return {
    id: `f${Date.now().toString(36)}${(seq++).toString(36)}`,
    name: "",
    type: "string",
    description: "",
    required: true,
    options: [],
    itemType: "string",
    children: [],
    ...partial,
  };
}

type Json = Record<string, unknown>;

function scalarSchema(type: ScalarType, options: string[]): Json {
  return type === "enum" ? { type: "string", enum: options.filter((o) => o.trim() !== "") } : { type };
}

function objectSchema(fields: Field[]): Json {
  const properties: Json = {};
  const required: string[] = [];
  for (const f of fields) {
    const name = f.name.trim();
    if (!name) continue;
    properties[name] = fieldSchema(f);
    if (f.required) required.push(name);
  }
  return { type: "object", properties, required, additionalProperties: false };
}

function fieldSchema(f: Field): Json {
  let s: Json;
  if (f.type === "object") s = objectSchema(f.children);
  else if (f.type === "array") s = { type: "array", items: f.itemType === "object" ? objectSchema(f.children) : scalarSchema(f.itemType, f.options) };
  else s = scalarSchema(f.type, f.options);
  return f.description.trim() ? { ...s, description: f.description.trim() } : s;
}

export function fieldsToSchema(fields: Field[]): Json {
  return objectSchema(fields);
}

const OBJECT_KEYS = new Set(["type", "properties", "required", "additionalProperties", "description"]);
const FIELD_KEYS = new Set(["type", "description", "enum", "items", "properties", "required", "additionalProperties"]);

/** Fields for an object schema, or null when it uses something the field view cannot show. */
export function schemaToFields(schema: unknown): Field[] | null {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return null;
  const s = schema as Json;
  if (s.type !== "object") return null;
  if (Object.keys(s).some((k) => !OBJECT_KEYS.has(k))) return null;
  if (s.additionalProperties !== undefined && s.additionalProperties !== false) return null;
  const props = (s.properties ?? {}) as Json;
  const req = new Set(Array.isArray(s.required) ? (s.required as string[]) : []);
  const out: Field[] = [];
  for (const [name, raw] of Object.entries(props)) {
    const f = propToField(name, raw, req.has(name));
    if (!f) return null;
    out.push(f);
  }
  return out;
}

function scalarOf(p: Json): { type: ScalarType; options: string[] } | null {
  if (Array.isArray(p.enum)) {
    if (p.type !== undefined && p.type !== "string") return null;
    if (!p.enum.every((e) => typeof e === "string")) return null;
    return { type: "enum", options: p.enum as string[] };
  }
  if (p.type === "string" || p.type === "number" || p.type === "integer" || p.type === "boolean") return { type: p.type, options: [] };
  return null;
}

function propToField(name: string, raw: unknown, required: boolean): Field | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const p = raw as Json;
  if (Object.keys(p).some((k) => !FIELD_KEYS.has(k))) return null;
  const description = typeof p.description === "string" ? p.description : "";
  if (p.type === "object") {
    const children = schemaToFields({ ...p, description: undefined });
    return children ? newField({ name, type: "object", description, required, children }) : null;
  }
  if (p.type === "array") {
    const items = p.items as Json | undefined;
    if (!items || typeof items !== "object") return null;
    if (items.type === "object") {
      const children = schemaToFields(items);
      return children ? newField({ name, type: "array", itemType: "object", description, required, children }) : null;
    }
    if (Object.keys(items).some((k) => k !== "type" && k !== "enum")) return null;
    const sc = scalarOf(items);
    return sc ? newField({ name, type: "array", itemType: sc.type, options: sc.options, description, required }) : null;
  }
  if (p.properties || p.items) return null;
  const sc = scalarOf(p);
  return sc ? newField({ name, ...sc, description, required }) : null;
}

/** "summary, sentiment, priority +1" for the collapsed panel. */
export function fieldSummary(schema: unknown): string {
  const props = schema && typeof schema === "object" ? ((schema as Json).properties as Json | undefined) : undefined;
  const names = props ? Object.keys(props) : [];
  if (!names.length) return "no fields yet";
  return names.length > 4 ? `${names.slice(0, 4).join(", ")} +${names.length - 4}` : names.join(", ");
}

// ---------------------------------------------------------------- templates

const obj = (properties: Json, extra: Json = {}): Json => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
  ...extra,
});

export const SCHEMA_TEMPLATES: { id: string; label: string; hint: string; name: string; schema: Json }[] = [
  {
    id: "sentiment",
    label: "Sentiment",
    hint: "Paste a review or message",
    name: "sentiment",
    schema: obj({
      sentiment: { type: "string", enum: ["positive", "neutral", "negative"] },
      confidence: { type: "number", description: "0 to 1" },
      reason: { type: "string", description: "One short sentence" },
    }),
  },
  {
    id: "contact",
    label: "Extract contact",
    hint: "Paste an email signature or business card text",
    name: "contact",
    schema: obj({
      name: { type: "string" },
      company: { type: "string" },
      email: { type: "string" },
      phone: { type: "string" },
      role: { type: "string", description: "Job title, empty if unknown" },
    }),
  },
  {
    id: "event",
    label: "Calendar event",
    hint: "e.g. 'Lunch with Ana next Tuesday 1pm at Café Lisboa'",
    name: "calendar_event",
    schema: obj({
      title: { type: "string" },
      date: { type: "string", description: "YYYY-MM-DD" },
      start_time: { type: "string", description: "HH:MM, 24h" },
      location: { type: "string" },
      attendees: { type: "array", items: { type: "string" } },
    }),
  },
  {
    id: "ticket",
    label: "Support ticket triage",
    hint: "Paste a customer message",
    name: "ticket",
    schema: obj({
      category: { type: "string", enum: ["billing", "shipping", "returns", "technical", "other"] },
      priority: { type: "integer", description: "1 (low) to 5 (urgent)" },
      summary: { type: "string", description: "One sentence" },
      needs_human: { type: "boolean" },
    }),
  },
  {
    id: "recipe",
    label: "Recipe",
    hint: "Ask for any recipe",
    name: "recipe",
    schema: obj({
      title: { type: "string" },
      servings: { type: "integer" },
      ingredients: {
        type: "array",
        items: obj({ item: { type: "string" }, amount: { type: "string" } }),
      },
      steps: { type: "array", items: { type: "string" } },
    }),
  },
];

export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: Json };
}

const tool = (name: string, description: string, properties: Json, required = Object.keys(properties)): ToolDef => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } },
});

export const TOOL_TEMPLATES: { label: string; tool: ToolDef; sample: string }[] = [
  {
    label: "Weather",
    tool: tool("get_weather", "Current weather for a city", {
      city: { type: "string", description: "City name, e.g. Lisbon" },
      unit: { type: "string", enum: ["celsius", "fahrenheit"] },
    }, ["city"]),
    sample: '{"temperature": 21, "conditions": "sunny", "humidity": 0.4}',
  },
  {
    label: "Web search",
    tool: tool("web_search", "Search the web and return the top results", {
      query: { type: "string" },
    }),
    sample: '[{"title": "Example result", "url": "https://example.com", "snippet": "…"}]',
  },
  {
    label: "Calculator",
    tool: tool("calculate", "Evaluate an arithmetic expression", {
      expression: { type: "string", description: "e.g. (12.5 * 4) / 3" },
    }),
    sample: '{"result": 16.67}',
  },
  {
    label: "Current time",
    tool: tool("get_current_time", "Current date and time in a time zone", {
      timezone: { type: "string", description: "IANA name, e.g. Europe/Lisbon" },
    }),
    sample: '{"iso": "2026-12-04T15:30:00+00:00"}',
  },
  {
    label: "Send email",
    tool: tool("send_email", "Send an email (nothing is really sent in the playground)", {
      to: { type: "string" },
      subject: { type: "string" },
      body: { type: "string" },
    }),
    sample: '{"status": "sent"}',
  },
];

/** A plausible fake result for a tool call, so testing a tool loop is one click. */
export function sampleResult(name: string): string {
  return TOOL_TEMPLATES.find((t) => t.tool.function.name === name)?.sample ?? '{"ok": true}';
}

export const GENERATE_SYSTEM_PROMPT = `You write JSON Schemas for LLM structured output.
Reply with ONLY one JSON object: a JSON Schema with "type": "object", "properties", "required" (list every property) and "additionalProperties": false.
Use only these property types: string, number, integer, boolean, string with "enum", array (with "items"), and nested object (same rules).
Give a short "description" to any field whose meaning or format is not obvious (dates, units, ranges). Use snake_case names.`;
