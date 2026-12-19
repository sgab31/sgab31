/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { classifierApplies, profileExcludes, ruleApplies } from "./path-rule-matcher";
import type {
  FileDescriptor,
  NormalizationChange,
  NormalizationResult,
  OntologyDiagnostic,
  OntologySchema,
  RuleProfile,
  RuleValueSpec
} from "./types";

export interface NormalizeOptions {
  applyRules?: boolean;
  addRequired?: boolean;
  unknownPolicy?: "keep" | "report" | "move-to-audit";
}

export function normalizeMetadata(
  input: Record<string, unknown>,
  schema: OntologySchema,
  profiles: RuleProfile[],
  file: FileDescriptor,
  options: NormalizeOptions = {}
): NormalizationResult {
  const metadata = cloneRecord(input);
  const changes: NormalizationChange[] = [];
  const diagnostics: OntologyDiagnostic[] = [];
  applyRenames(metadata, schema, changes, diagnostics, file.path);
  normalizeEmptyStrings(metadata, changes);
  normalizeLists(metadata, schema, changes);
  normalizeEnums(metadata, schema, changes);
  normalizeDates(metadata, schema, changes);

  if (options.applyRules !== false) applyProfileRules(metadata, schema, profiles, file, changes, diagnostics);
  if (options.addRequired !== false) addRequired(metadata, schema, file, changes);
  handleUnknown(metadata, schema, options.unknownPolicy ?? "keep", changes, diagnostics, file.path);
  const beforeOrder = Object.keys(metadata);
  const ordered = orderMetadata(metadata, schema.order);
  const afterOrder = Object.keys(ordered);
  if (!same(beforeOrder, afterOrder)) changes.push({ kind: "normalize", property: "__order", before: beforeOrder, after: afterOrder, source: "schema.order" });
  validateMetadata(ordered, schema, diagnostics, file.path);
  return { metadata: ordered, changes, diagnostics };
}

function normalizeEmptyStrings(metadata: Record<string, unknown>, changes: NormalizationChange[]): void {
  for (const [property, value] of Object.entries(metadata)) {
    if (typeof value !== "string" || value === "" || value.trim() !== "") continue;
    metadata[property] = "";
    changes.push({ kind: "normalize", property, before: value, after: "", source: "schema.empty-strings" });
  }
}

function normalizeDates(metadata: Record<string, unknown>, schema: OntologySchema, changes: NormalizationChange[]): void {
  for (const [property, type] of Object.entries(schema.types)) {
    const before = metadata[property];
    if (typeof before !== "string" || !before) continue;
    let after = before;
    if (type === "date") {
      const french = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(before);
      const [, day, month, year] = french ?? [];
      if (day && month && year) after = `${year}-${month}-${day}`;
    }
    if (type === "datetime") {
      const iso = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(before);
      const [, year, month, day, hour, minute] = iso ?? [];
      if (year && month && day && hour && minute) after = `${day}/${month}/${year.slice(-2)} ${hour}:${minute}`;
    }
    if (after !== before) {
      metadata[property] = after;
      changes.push({ kind: "normalize", property, before, after, source: "schema.formats" });
    }
  }
}

export function validateMetadata(metadata: Record<string, unknown>, schema: OntologySchema, diagnostics: OntologyDiagnostic[], filePath?: string): void {
  for (const property of schema.required) {
    if (isEmpty(metadata[property])) diagnostics.push(warning("metadata.required-empty", `La propriété obligatoire '${property}' est vide.`, filePath, property));
  }
  for (const [property, value] of Object.entries(metadata)) {
    const expected = schema.types[property];
    if (expected === "list" && !Array.isArray(value)) diagnostics.push(warning("metadata.list-malformed", `La propriété '${property}' doit être une liste.`, filePath, property, value));
    const allowed = schema.enums[property];
    if (allowed && !isEmpty(value) && (typeof value !== "string" || !allowed.includes(value))) {
      diagnostics.push(warning("metadata.invalid-enum", `Valeur invalide pour '${property}' : ${String(value)}.`, filePath, property, value));
    }
    if (expected === "date" && typeof value === "string" && value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      diagnostics.push(warning("metadata.invalid-date", `La date '${property}' ne respecte pas YYYY-MM-DD.`, filePath, property, value));
    }
  }
}

function applyRenames(metadata: Record<string, unknown>, schema: OntologySchema, changes: NormalizationChange[], diagnostics: OntologyDiagnostic[], filePath: string): void {
  for (const [from, to] of Object.entries(schema.renames)) {
    if (!has(metadata, from)) continue;
    if (has(metadata, to) && !isEmpty(metadata[to])) {
      diagnostics.push(warning("metadata.rename-conflict", `Renommage '${from}' → '${to}' non appliqué car la cible existe déjà.`, filePath, from, metadata[from]));
      continue;
    }
    const value = metadata[from];
    metadata[to] = value;
    delete metadata[from];
    changes.push({ kind: "rename", property: to, fromProperty: from, before: value, after: value, source: "schema.renames" });
  }
}

function normalizeLists(metadata: Record<string, unknown>, schema: OntologySchema, changes: NormalizationChange[]): void {
  for (const property of schema.lists) {
    if (!has(metadata, property)) continue;
    const before = metadata[property];
    const after = unique(asList(before));
    if (!same(before, after)) {
      metadata[property] = after;
      changes.push({ kind: "normalize", property, before, after, source: "schema.lists" });
    }
  }
}

function normalizeEnums(metadata: Record<string, unknown>, schema: OntologySchema, changes: NormalizationChange[]): void {
  for (const [property, allowed] of Object.entries(schema.enums)) {
    const before = metadata[property];
    if (typeof before !== "string" || allowed.includes(before)) continue;
    const matches = allowed.filter((candidate) => comparable(candidate) === comparable(before));
    if (matches.length === 1) {
      metadata[property] = matches[0];
      changes.push({ kind: "normalize", property, before, after: matches[0], source: `schema.enums.${property}` });
    }
  }
}

function applyProfileRules(metadata: Record<string, unknown>, schema: OntologySchema, profiles: RuleProfile[], file: FileDescriptor, changes: NormalizationChange[], diagnostics: OntologyDiagnostic[]): void {
  const actions: Array<{ property: string; raw: unknown; source: string }> = [];
  for (const profile of profiles) {
    if (profile.enabled === false || profileExcludes(profile, file.path)) continue;
    const profileRules = profile.rules ?? [];
    const matchingRules = profileRules.filter((rule) => ruleApplies(rule, file.path));
    if (profileRules.length && !matchingRules.length) continue;
    for (const rule of matchingRules) {
      for (const [property, rawSpec] of Object.entries(rule.set ?? {})) {
        actions.push({ property, raw: rawSpec, source: rule.name ?? profile.profileName });
      }
    }
    for (const classifier of profile.classifiers ?? []) {
      if (!classifierApplies(classifier, file)) continue;
      for (const [property, value] of Object.entries(classifier.then ?? {})) {
        actions.push({ property, raw: { mode: classifier.mode ?? "replace", value }, source: classifier.name ?? profile.profileName });
      }
    }
  }

  const replacements = new Map<string, { value: unknown; source: string }>();
  const conflicted = new Set<string>();
  for (const action of actions) {
    const spec = asSpec(action.raw);
    if ((spec.mode ?? "replace") !== "replace") continue;
    const previous = replacements.get(action.property);
    if (previous && !same(previous.value, spec.value)) {
      conflicted.add(action.property);
      diagnostics.push(warning("rules.runtime-contradiction", `Règles contradictoires pour '${action.property}' : '${previous.source}' et '${action.source}'. Aucune des deux valeurs n'est appliquée.`, file.path, action.property, spec.value));
    } else replacements.set(action.property, { value: spec.value, source: action.source });
  }
  for (const action of actions) {
    if (!conflicted.has(action.property)) applySpec(metadata, schema, action.property, action.raw, file, action.source, changes, diagnostics);
  }
}

function applySpec(metadata: Record<string, unknown>, schema: OntologySchema, property: string, raw: unknown, file: FileDescriptor, source: string, changes: NormalizationChange[], diagnostics: OntologyDiagnostic[]): void {
  const spec = asSpec(raw);
  const mode = spec.mode ?? "replace";
  const known = property in schema.types || schema.required.includes(property) || schema.optional.includes(property);
  if (!known) {
    diagnostics.push(warning("rules.unknown-property", `La règle '${source}' cible la propriété inconnue '${property}'.`, file.path, property, spec.value));
    return;
  }
  const allowed = schema.enums[property];
  if (allowed && typeof spec.value === "string" && mode !== "from-filename" && mode !== "from-path-segment" && !allowed.includes(spec.value)) {
    diagnostics.push(warning("rules.invalid-enum", `La règle '${source}' propose une valeur invalide pour '${property}' : ${spec.value}.`, file.path, property, spec.value));
    return;
  }
  if (schema.types[property] === "list" && mode !== "ensure-list" && spec.value !== undefined && !Array.isArray(spec.value)) {
    diagnostics.push(warning("rules.list-assigned-scalar", `La règle '${source}' affecte un scalaire à la liste '${property}'.`, file.path, property, spec.value));
    return;
  }
  const before = metadata[property];
  let after = before;
  if (mode === "replace") after = spec.value;
  else if (mode === "set-if-empty") { if (isEmpty(before)) after = spec.value; }
  else if (mode === "ensure-list") after = unique([...asList(before), ...asList(spec.value)]);
  else if (mode === "from-filename") after = file.basename;
  else if (mode === "from-path-segment") after = fromPathSegment(file.path, spec);
  else {
    diagnostics.push(warning("rules.unknown-mode", `Mode inconnu '${mode}'.`, source, property, mode));
    return;
  }
  if ((mode === "from-filename" || mode === "from-path-segment") && isEmpty(after)) return;
  if (schema.types[property] === "list" && mode !== "ensure-list") after = unique(asList(after));
  if (!same(before, after) && !(mode === "set-if-empty" && !isEmpty(before))) {
    metadata[property] = after;
    changes.push({ kind: before === undefined ? "add" : "update", property, before, after, source });
  }
}

function addRequired(metadata: Record<string, unknown>, schema: OntologySchema, file: FileDescriptor, changes: NormalizationChange[]): void {
  for (const property of schema.required) {
    if (has(metadata, property)) continue;
    const after = schema.defaults[property] ?? inferredTimestamp(property, file);
    metadata[property] = after ?? "";
    changes.push({ kind: "add", property, before: undefined, after: metadata[property], source: "schema.required/defaults" });
  }
}

function handleUnknown(metadata: Record<string, unknown>, schema: OntologySchema, policy: "keep" | "report" | "move-to-audit", changes: NormalizationChange[], diagnostics: OntologyDiagnostic[], filePath: string): void {
  const known = new Set([...schema.required, ...schema.optional, ...Object.keys(schema.types)]);
  const unknown = Object.keys(metadata).filter((property) => !known.has(property));
  if (policy === "keep") return;
  for (const property of unknown) diagnostics.push(warning("metadata.unknown-property", `${policy === "move-to-audit" ? "Propriété inconnue à déplacer vers l'audit" : "Propriété inconnue conservée"} : '${property}'.`, filePath, property, metadata[property]));
  if (policy !== "move-to-audit" || !unknown.length) return;
  const audit = isRecord(metadata.metadata_cleaner_audit) ? cloneRecord(metadata.metadata_cleaner_audit) : {};
  const moved = isRecord(audit.unknown) ? cloneRecord(audit.unknown) : {};
  for (const property of unknown.filter((item) => item !== "metadata_cleaner_audit")) {
    moved[property] = metadata[property];
    delete metadata[property];
    changes.push({ kind: "rename", property: "metadata_cleaner_audit", fromProperty: property, before: moved[property], after: audit, source: "unknown-policy.move-to-audit" });
  }
  audit.unknown = moved;
  metadata.metadata_cleaner_audit = audit;
}

function fromPathSegment(filePath: string, spec: RuleValueSpec): string {
  const folders = filePath.replace(/\\/g, "/").split("/").slice(0, -1);
  const base = String(spec.base ?? "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const baseParts = base ? base.split("/") : [];
  const found = baseParts.length ? findSequence(folders, baseParts) : 0;
  const start = found >= 0 ? found + baseParts.length : -1;
  const segment = start >= 0 ? folders[start + Number(spec.index ?? 0)] ?? "" : "";
  return spec.transform === "slug-lower" ? slug(segment) : segment;
}

function orderMetadata(metadata: Record<string, unknown>, order: string[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const property of order) if (has(metadata, property)) result[property] = metadata[property];
  for (const [property, value] of Object.entries(metadata)) if (!has(result, property)) result[property] = value;
  return result;
}

function inferredTimestamp(property: string, file: FileDescriptor): string | undefined {
  if (property !== "création" && property !== "modification") return undefined;
  const time = property === "création" ? file.ctime : file.mtime;
  if (!time) return "";
  const date = new Date(time);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${String(date.getFullYear()).slice(-2)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function asSpec(value: unknown): RuleValueSpec {
  return isRecord(value) && ("mode" in value || "value" in value || "base" in value) ? value as RuleValueSpec : { mode: "replace", value };
}

function asList(value: unknown): unknown[] {
  if (value === undefined || value === null || value === "") return [];
  return Array.isArray(value) ? value.map((item) => nestedWikilink(item) ?? item) : [value];
}

function nestedWikilink(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined;
  let current: unknown = value;
  let depth = 0;
  while (Array.isArray(current) && current.length === 1) { current = current[0]; depth += 1; }
  return depth >= 1 && typeof current === "string" && current.trim() ? `[[${current.trim()}]]` : undefined;
}
function unique(values: unknown[]): unknown[] { const seen = new Set<string>(); return values.filter((value) => { const key = JSON.stringify(value); if (seen.has(key)) return false; seen.add(key); return true; }); }
function same(a: unknown, b: unknown): boolean { return JSON.stringify(a) === JSON.stringify(b); }
function has(record: Record<string, unknown>, key: string): boolean { return Object.prototype.hasOwnProperty.call(record, key); }
function isEmpty(value: unknown): boolean { return value === undefined || value === null || (typeof value === "string" && !value.trim()) || (Array.isArray(value) && !value.length); }
function comparable(value: string): string { return slug(value).replace(/-/g, "_"); }
function slug(value: string): string { return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); }
function cloneRecord(record: Record<string, unknown>): Record<string, unknown> { return structuredCloneSafe(record) as Record<string, unknown>; }
function structuredCloneSafe<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
function isRecord(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function findSequence(items: string[], sequence: string[]): number { for (let index = 0; index <= items.length - sequence.length; index += 1) if (sequence.every((value, offset) => items[index + offset] === value)) return index; return -1; }
function warning(code: string, message: string, filePath?: string, property?: string, value?: unknown): OntologyDiagnostic { return { code, severity: "warning", message, filePath, property, value }; }
