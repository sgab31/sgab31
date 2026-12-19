/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { parse } from "yaml";
import type { OntologyDiagnostic, RuleProfile, RulesLoadResult } from "./types";

export interface RuleSource {
  path: string;
  content: string;
}

export function loadRuleTexts(sources: RuleSource[]): RulesLoadResult {
  const profiles: RuleProfile[] = [];
  const diagnostics: OntologyDiagnostic[] = [];

  for (const source of sources) {
    if (/readme/i.test(source.path) || !source.path.endsWith(".rules.md")) continue;
    try {
      const parsed = parse(extractYamlBlock(source.content));
      if (!isRecord(parsed)) {
        diagnostics.push(error("rules.invalid-root", "La règle doit contenir un objet YAML.", source.path));
        continue;
      }
      validateSections(parsed, source.path, diagnostics);
      const profileName = String(parsed.name ?? basename(source.path).replace(/\.rules$/i, ""));
      profiles.push({
        ...parsed,
        sourcePath: source.path,
        profileName,
        priority: numberOr(parsed.priority, /global/i.test(profileName) ? 0 : 100)
      } as RuleProfile);
    } catch (cause) {
      diagnostics.push(error("rules.invalid-yaml", `YAML invalide : ${message(cause)}`, source.path));
    }
  }

  profiles.sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100) || a.profileName.localeCompare(b.profileName));
  return { profiles: profiles.filter((profile) => profile.enabled !== false), diagnostics };
}

function validateSections(parsed: Record<string, unknown>, filePath: string, diagnostics: OntologyDiagnostic[]): void {
  for (const section of ["include", "rules", "classifiers"] as const) {
    if (parsed[section] !== undefined && !Array.isArray(parsed[section])) diagnostics.push(error("rules.invalid-section", `La section '${section}' doit être une liste.`, filePath));
  }
  if (parsed.schemaFix !== undefined && !isRecord(parsed.schemaFix)) diagnostics.push(error("rules.invalid-section", "La section 'schemaFix' doit être un objet.", filePath));
  if (parsed.exclude !== undefined && !Array.isArray(parsed.exclude) && !isRecord(parsed.exclude)) diagnostics.push(error("rules.invalid-section", "La section 'exclude' doit être une liste ou un objet.", filePath));
  if (isRecord(parsed.exclude) && parsed.exclude.folders !== undefined && !Array.isArray(parsed.exclude.folders)) diagnostics.push(error("rules.invalid-section", "La section 'exclude.folders' doit être une liste.", filePath));
}

function extractYamlBlock(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("---")) return raw;
  const match = /^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(trimmed);
  return match?.[1] ?? raw;
}

function basename(path: string): string {
  return path.replace(/\\/g, "/").split("/").pop()?.replace(/\.md$/i, "") ?? path;
}

function numberOr(value: unknown, fallback: number): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function error(code: string, text: string, filePath: string): OntologyDiagnostic {
  return { code, severity: "error", message: text, filePath };
}
