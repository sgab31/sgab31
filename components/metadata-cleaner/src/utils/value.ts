export function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
}

export function asList(value: unknown): unknown[] {
  if (value === undefined || value === null || value === "") return [];
  return Array.isArray(value) ? value : [value];
}

export function uniqueList(values: unknown[]): unknown[] {
  const seen = new Set<string>();
  const out: unknown[] = [];
  for (const item of values) {
    const key = String(item);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

export function displayValue(value: unknown): string {
  if (value === undefined) return "(absent)";
  if (value === null) return "null";
  if (value === "") return "(vide)";
  if (Array.isArray(value)) return value.length ? value.join(", ") : "[]";
  return String(value);
}
