import type { TFile } from "obsidian";

export type ChangeGroup = "renames" | "normalization" | "defaults" | "enrichment" | "rules" | "validation" | "restore";
export type ChangeKind = "rename" | "add" | "update" | "normalize" | "validate" | "restore";

export interface CleanerChange {
  group: ChangeGroup;
  kind?: ChangeKind;
  label: string;
  field?: string;
  oldField?: string;
  newField?: string;
  before?: unknown;
  after?: unknown;
  ruleName?: string;
}

export interface CleanerConflict {
  field: string;
  message: string;
  before?: unknown;
  after?: unknown;
  source?: string;
}

export interface FileReport {
  path: string;
  changes: CleanerChange[];
  conflicts: CleanerConflict[];
  errors: string[];
  ignored?: boolean;
}

export interface RunReport {
  version: string;
  mode: "preview" | "apply" | "test" | "restore";
  scope: string;
  analyzed: number;
  affected: number;
  ignored: number;
  errors: number;
  files: FileReport[];
  elapsedMs: number;
}

export interface ProcessContext {
  file: TFile;
  content: string;
  yaml: Record<string, unknown>;
  body: string;
  changes: CleanerChange[];
  conflicts: CleanerConflict[];
}

export interface RuleTarget {
  folder?: string;
  recursive?: boolean;
}

export interface RuleSetSpec {
  mode?: string;
  value?: unknown;
  base?: string;
  index?: number;
  transform?: string;
}

export interface RuleDefinition {
  name?: string;
  target?: RuleTarget;
  set?: Record<string, RuleSetSpec | string | number | boolean | null>;
}

export interface ClassifierDefinition {
  name?: string;
  mode?: string;
  if?: {
    folder?: string;
    filenameContains?: string | string[];
  };
  then?: Record<string, unknown>;
}

export interface RuleSet {
  enabled?: boolean;
  __name: string;
  __path: string;
  priority: number;
  schemaFix?: {
    addRequired?: boolean;
    addOptional?: boolean;
    coerceLists?: boolean;
    normalizeEnums?: boolean;
  };
  rules?: RuleDefinition[];
  classifiers?: ClassifierDefinition[];
}

export interface RuleActionInput {
  field: string;
  value: unknown;
  yaml: Record<string, unknown>;
  file: TFile;
  ruleName: string;
}

export interface RuleActionResult {
  changed: boolean;
  before?: unknown;
  after?: unknown;
  label?: string;
}

export interface RuleAction {
  name: string;
  execute(input: RuleActionInput): RuleActionResult;
}
