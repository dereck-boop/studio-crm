/** Web form field definitions, stored as JSON on LeadForm.fields. */
export const FIELD_TYPES = ["text", "email", "tel", "textarea", "select", "date", "number"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

/** Which Lead column a field fills. "extra" answers are kept in the lead's form details only. */
export const FIELD_TARGETS = {
  name: "Name",
  email: "Email",
  phone: "Phone",
  artistName: "Artist / band name",
  message: "Message",
  projectType: "Project type",
  serviceType: "Service",
  budget: "Budget ($)",
  desiredDate: "Desired date",
  extra: "Extra info",
} as const;
export type FieldTarget = keyof typeof FIELD_TARGETS;

export type FormField = { id: string; label: string; type: FieldType; required: boolean; options?: string[]; target: FieldTarget };

export const DEFAULT_FIELDS: FormField[] = [
  { id: "f_name", label: "Your name", type: "text", required: true, target: "name" },
  { id: "f_email", label: "Email", type: "email", required: true, target: "email" },
  { id: "f_phone", label: "Phone", type: "tel", required: false, target: "phone" },
  { id: "f_artist", label: "Artist / band name", type: "text", required: false, target: "artistName" },
  { id: "f_type", label: "What are you working on?", type: "select", required: false, options: ["Single", "EP", "Album", "Podcast", "Other"], target: "projectType" },
  { id: "f_service", label: "What do you need?", type: "select", required: false, options: ["Recording", "Mixing", "Mastering", "Production", "Not sure yet"], target: "serviceType" },
  { id: "f_budget", label: "Budget ($)", type: "number", required: false, target: "budget" },
  { id: "f_date", label: "Ideal start date", type: "date", required: false, target: "desiredDate" },
  { id: "f_message", label: "Tell us about your project", type: "textarea", required: true, target: "message" },
];

/** Parses and cleans fields from the builder (or the database). */
export function parseFields(raw: unknown): FormField[] {
  const list = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
  if (!Array.isArray(list)) return [];
  return list
    .map((f: Partial<FormField>, i): FormField => ({
      id: String(f.id || `f_${Date.now().toString(36)}_${i}`).replace(/[^\w]/g, "_"),
      label: String(f.label ?? "").trim().slice(0, 200),
      type: FIELD_TYPES.includes(f.type as FieldType) ? (f.type as FieldType) : "text",
      required: Boolean(f.required),
      options: f.type === "select" ? (f.options ?? []).map((o) => String(o).trim()).filter(Boolean).slice(0, 50) : undefined,
      target: f.target && f.target in FIELD_TARGETS ? f.target : "extra",
    }))
    .filter((f) => f.label);
}

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "form";
