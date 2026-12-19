/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
export type SchemaValueType = "string" | "list" | "date" | "datetime" | "number" | "boolean";

export interface OntologySchema {
  required: string[];
  optional: string[];
  order: string[];
  types: Record<string, SchemaValueType>;
  formats: Record<string, string>;
  renames: Record<string, string>;
  enums: Record<string, string[]>;
  defaults: Record<string, unknown>;
  lists: string[];
}

export type RuleMode = "replace" | "set-if-empty" | "ensure-list" | "from-filename" | "from-path-segment";

export interface RuleTarget {
  folder?: string;
  recursive?: boolean;
}

export interface RuleValueSpec {
  mode?: string;
  value?: unknown;
  base?: string;
  index?: number;
  transform?: string;
}

export interface MetadataRule {
  name?: string;
  target?: RuleTarget;
  set?: Record<string, RuleValueSpec | unknown>;
}

export interface ClassifierRule {
  name?: string;
  mode?: string;
  if?: { folder?: string; filenameContains?: string | string[] };
  then?: Record<string, unknown>;
}

export interface RuleProfile {
  name?: string;
  enabled?: boolean;
  priority?: number;
  include?: string[];
  exclude?: { folders?: string[] } | string[];
  schemaFix?: {
    addRequired?: boolean;
    addOptional?: boolean;
    coerceLists?: boolean;
    normalizeEnums?: boolean;
  };
  rules?: MetadataRule[];
  classifiers?: ClassifierRule[];
  sourcePath: string;
  profileName: string;
}

export type DiagnosticSeverity = "error" | "warning" | "info";

export interface OntologyDiagnostic {
  code: string;
  severity: DiagnosticSeverity;
  message: string;
  filePath?: string;
  profile?: string;
  rule?: string;
  property?: string;
  value?: unknown;
  suggestion?: string;
}

export interface SchemaLoadResult {
  schema?: OntologySchema;
  diagnostics: OntologyDiagnostic[];
}

export interface RulesLoadResult {
  profiles: RuleProfile[];
  diagnostics: OntologyDiagnostic[];
}

export interface FileDescriptor {
  path: string;
  basename: string;
  ctime?: number;
  mtime?: number;
}

export interface NormalizationChange {
  kind: "rename" | "normalize" | "add" | "update";
  property: string;
  fromProperty?: string;
  before?: unknown;
  after?: unknown;
  source: string;
}

export interface NormalizationResult {
  metadata: Record<string, unknown>;
  changes: NormalizationChange[];
  diagnostics: OntologyDiagnostic[];
}

export const SUPPORTED_RULE_MODES: ReadonlySet<string> = new Set([
  "replace",
  "set-if-empty",
  "ensure-list",
  "from-filename",
  "from-path-segment"
]);
