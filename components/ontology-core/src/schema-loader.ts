/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { parse } from "yaml";
import type { OntologyDiagnostic, OntologySchema, SchemaLoadResult, SchemaValueType } from "./types";

const EXPECTED_ARRAYS = ["required", "optional", "order", "lists"] as const;
const EXPECTED_RECORDS = ["types", "formats", "renames", "enums", "defaults"] as const;
const VALUE_TYPES = new Set<SchemaValueType>(["string", "list", "date", "datetime", "number", "boolean"]);

export function loadSchemaText(source: string, filePath = "Schema.yaml"): SchemaLoadResult {
  let parsed: unknown;
  try {
    parsed = parse(source);
  } catch (error) {
    return { diagnostics: [diagnostic("schema.invalid-yaml", `YAML invalide : ${errorMessage(error)}`, filePath)] };
  }
  return validateSchemaObject(parsed, filePath);
}

export function validateSchemaObject(input: unknown, filePath = "Schema.yaml"): SchemaLoadResult {
  const diagnostics: OntologyDiagnostic[] = [];
  if (!isRecord(input)) {
    return { diagnostics: [diagnostic("schema.invalid-root", "Le schéma doit être un objet YAML.", filePath)] };
  }

  for (const key of EXPECTED_ARRAYS) {
    if (!Array.isArray(input[key]) || !(input[key] as unknown[]).every((item) => typeof item === "string")) {
      diagnostics.push(diagnostic("schema.invalid-section", `La section '${key}' doit être une liste de chaînes.`, filePath, key));
    }
  }
  for (const key of EXPECTED_RECORDS) {
    if (!isRecord(input[key])) diagnostics.push(diagnostic("schema.invalid-section", `La section '${key}' doit être un objet.`, filePath, key));
  }
  if (diagnostics.some((item) => item.severity === "error")) return { diagnostics };

  const schema: OntologySchema = {
    required: [...(input.required as string[])],
    optional: [...(input.optional as string[])],
    order: [...(input.order as string[])],
    types: { ...(input.types as Record<string, SchemaValueType>) },
    formats: { ...(input.formats as Record<string, string>) },
    renames: { ...(input.renames as Record<string, string>) },
    enums: normalizeEnums(input.enums as Record<string, unknown>, diagnostics, filePath),
    defaults: { ...(input.defaults as Record<string, unknown>) },
    lists: [...(input.lists as string[])]
  };

  const declared = new Set([...schema.required, ...schema.optional, ...Object.keys(schema.types)]);
  for (const property of schema.required) {
    if (!(property in schema.types)) diagnostics.push(diagnostic("schema.required-without-type", `La propriété obligatoire '${property}' n'a pas de type.`, filePath, property));
  }
  for (const property of schema.order) {
    if (!declared.has(property)) diagnostics.push(diagnostic("schema.order-unknown-property", `La propriété '${property}' est ordonnée mais non déclarée.`, filePath, property));
  }
  for (const property of schema.lists) {
    if (schema.types[property] !== "list") diagnostics.push(diagnostic("schema.list-type-mismatch", `La propriété '${property}' figure dans lists mais son type n'est pas 'list'.`, filePath, property));
  }
  for (const [property, type] of Object.entries(schema.types)) {
    if (!VALUE_TYPES.has(type)) diagnostics.push(diagnostic("schema.unknown-type", `Le type '${type}' de '${property}' est inconnu.`, filePath, property, type));
  }
  for (const [from, to] of Object.entries(schema.renames)) {
    if (!declared.has(to)) diagnostics.push(diagnostic("schema.rename-target-missing", `Le renommage '${from}' cible la propriété inexistante '${to}'.`, filePath, from, to));
  }

  return { schema, diagnostics };
}

function normalizeEnums(input: Record<string, unknown>, diagnostics: OntologyDiagnostic[], filePath: string): Record<string, string[]> {
  const enums: Record<string, string[]> = {};
  for (const [property, values] of Object.entries(input)) {
    if (!Array.isArray(values) || !values.every((value) => typeof value === "string")) {
      diagnostics.push(diagnostic("schema.invalid-enum", `L'énumération '${property}' doit être une liste de chaînes.`, filePath, property));
      continue;
    }
    enums[property] = [...values];
  }
  return enums;
}

function diagnostic(code: string, message: string, filePath: string, property?: string, value?: unknown): OntologyDiagnostic {
  return { code, severity: "error", message, filePath, property, value };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
