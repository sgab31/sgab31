/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { SUPPORTED_RULE_MODES, type MetadataRule, type OntologyDiagnostic, type OntologySchema, type RuleProfile, type RuleValueSpec } from "./types";

export interface CoherenceOptions {
  folderExists?: (folder: string) => boolean;
}

export function validateCoherence(schema: OntologySchema, profiles: RuleProfile[], options: CoherenceOptions = {}): OntologyDiagnostic[] {
  const diagnostics: OntologyDiagnostic[] = [];
  const properties = new Set([...schema.required, ...schema.optional, ...Object.keys(schema.types)]);
  const profileNames = new Set(profiles.map((profile) => normalizedProfileName(profile.profileName)));

  for (const profile of profiles) {
    for (const included of profile.include ?? []) {
      if (!profileNames.has(normalizedProfileName(included))) diagnostics.push(problem("rules.missing-profile", `Le profil inclus '${included}' est introuvable.`, profile, undefined, undefined, included, "Corriger include ou créer le profil."));
    }
    for (const rule of profile.rules ?? []) validateRule(schema, properties, profile, rule, diagnostics, options);
    for (const classifier of profile.classifiers ?? []) {
      const mode = classifier.mode ?? "replace";
      if (!SUPPORTED_RULE_MODES.has(mode)) diagnostics.push(problem("rules.unknown-mode", `Mode inconnu '${mode}'.`, profile, classifier.name, undefined, mode));
      for (const [property, value] of Object.entries(classifier.then ?? {})) validateAssignment(schema, properties, profile, classifier.name, property, mode, value, diagnostics);
    }
  }

  detectContradictions(profiles, diagnostics);
  return diagnostics;
}

function validateRule(schema: OntologySchema, properties: Set<string>, profile: RuleProfile, rule: MetadataRule, diagnostics: OntologyDiagnostic[], options: CoherenceOptions): void {
  const folder = rule.target?.folder;
  if (folder && options.folderExists && !options.folderExists(folder)) diagnostics.push(problem("rules.missing-folder", `Le dossier cible '${folder}' n'existe pas.`, profile, rule.name, undefined, folder, "Créer le dossier ou corriger target.folder."));
  for (const [property, raw] of Object.entries(rule.set ?? {})) {
    const spec = normalizeSpec(raw);
    const mode = spec.mode ?? "replace";
    if (!SUPPORTED_RULE_MODES.has(mode)) diagnostics.push(problem("rules.unknown-mode", `Mode inconnu '${mode}'.`, profile, rule.name, property, mode));
    validateAssignment(schema, properties, profile, rule.name, property, mode, spec.value, diagnostics);
    if (mode === "from-path-segment" && typeof spec.base !== "string") diagnostics.push(problem("rules.path-base-missing", `Le mode from-path-segment de '${property}' exige une base.`, profile, rule.name, property));
  }
}

function validateAssignment(schema: OntologySchema, properties: Set<string>, profile: RuleProfile, ruleName: string | undefined, property: string, mode: string, value: unknown, diagnostics: OntologyDiagnostic[]): void {
  if (!properties.has(property)) diagnostics.push(problem("rules.unknown-property", `La propriété '${property}' n'existe pas dans le schéma.`, profile, ruleName, property, value, "Déclarer la propriété dans le schéma ou corriger la règle."));
  const allowed = schema.enums[property];
  if (allowed && mode !== "from-filename" && mode !== "from-path-segment" && value !== undefined && typeof value === "string" && !allowed.includes(value)) {
    diagnostics.push(problem("rules.invalid-enum", `La valeur '${value}' n'appartient pas à enums.${property}.`, profile, ruleName, property, value));
  }
  if (schema.types[property] === "list" && mode !== "ensure-list" && value !== undefined && !Array.isArray(value)) {
    diagnostics.push(problem("rules.list-assigned-scalar", `La propriété liste '${property}' reçoit une chaîne ou un scalaire.`, profile, ruleName, property, value, "Utiliser ensure-list ou fournir une liste YAML."));
  }
}

function detectContradictions(profiles: RuleProfile[], diagnostics: OntologyDiagnostic[]): void {
  const assignments = new Map<string, { value: unknown; profile: RuleProfile; rule: string }>();
  for (const profile of profiles) {
    for (const rule of profile.rules ?? []) {
      const folder = rule.target?.folder ?? "*";
      const recursive = rule.target?.recursive !== false;
      for (const [property, raw] of Object.entries(rule.set ?? {})) {
        const spec = normalizeSpec(raw);
        if ((spec.mode ?? "replace") !== "replace") continue;
        const key = `${folder}|${recursive}|${property}`;
        const previous = assignments.get(key);
        if (previous && JSON.stringify(previous.value) !== JSON.stringify(spec.value)) {
          diagnostics.push(problem(
            "rules.contradiction",
            `Règles contradictoires sur '${folder}' pour '${property}' : '${String(previous.value)}' et '${String(spec.value)}'.`,
            profile,
            rule.name,
            property,
            spec.value,
            `Comparer avec ${previous.profile.sourcePath} (${previous.rule}).`
          ));
        } else assignments.set(key, { value: spec.value, profile, rule: rule.name ?? profile.profileName });
      }
    }
  }
}

function normalizeSpec(value: unknown): RuleValueSpec {
  return isRecord(value) && ("mode" in value || "value" in value || "base" in value) ? value as RuleValueSpec : { mode: "replace", value };
}

function normalizedProfileName(value: string): string { return value.replace(/\.rules(?:\.md)?$/i, "").trim().toLowerCase(); }
function isRecord(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function problem(code: string, message: string, profile: RuleProfile, rule?: string, property?: string, value?: unknown, suggestion?: string): OntologyDiagnostic {
  return { code, severity: "error", message, filePath: profile.sourcePath, profile: profile.profileName, rule, property, value, suggestion };
}
