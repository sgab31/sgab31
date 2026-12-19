import { TFile, normalizePath, type App } from "obsidian";
import {
  loadRuleTexts,
  loadSchemaText,
  validateCoherence,
  type OntologyDiagnostic,
  type OntologySchema,
  type RuleProfile
} from "@sgab31/sga-ontology-core";
import type { MetadataCleanerSettings } from "../settings/defaults";

export interface OntologyState {
  status: "valid" | "warning" | "error";
  loadedAt: number;
  schema?: OntologySchema;
  profiles: RuleProfile[];
  diagnostics: OntologyDiagnostic[];
}

export class OntologyService {
  private cached?: { fingerprint: string; state: OntologyState };

  constructor(private app: App, private settings: MetadataCleanerSettings) {}

  updateSettings(settings: MetadataCleanerSettings): void {
    this.settings = settings;
    this.invalidate();
  }

  invalidate(): void {
    this.cached = undefined;
  }

  async load(force = false): Promise<OntologyState> {
    const schemaFile = this.app.vault.getAbstractFileByPath(normalizePath(this.settings.schemaPath));
    const ruleFiles = this.app.vault
      .getMarkdownFiles()
      .filter((file) => file.path.startsWith(`${normalizePath(this.settings.rulesFolder)}/`) && file.name.endsWith(".rules.md") && !/readme/i.test(file.name));
    const fingerprint = [schemaFile instanceof TFile ? `${schemaFile.path}:${schemaFile.stat.mtime}` : "missing", ...ruleFiles.map((file) => `${file.path}:${file.stat.mtime}`)].sort().join("|");
    if (!force && this.cached?.fingerprint === fingerprint) return this.cached.state;

    const diagnostics: OntologyDiagnostic[] = [];
    if (!(schemaFile instanceof TFile)) {
      diagnostics.push({ code: "schema.missing", severity: "error", message: `Schéma introuvable : ${this.settings.schemaPath}`, filePath: this.settings.schemaPath, suggestion: "Vérifier le chemin dans les paramètres." });
      return this.remember(fingerprint, undefined, [], diagnostics);
    }

    const schemaResult = loadSchemaText(await this.app.vault.read(schemaFile), schemaFile.path);
    diagnostics.push(...schemaResult.diagnostics);
    const sources = await Promise.all(ruleFiles.map(async (file) => ({ path: file.path, content: await this.app.vault.read(file) })));
    const rulesResult = loadRuleTexts(sources);
    diagnostics.push(...rulesResult.diagnostics);
    if (schemaResult.schema) {
      diagnostics.push(...validateCoherence(schemaResult.schema, rulesResult.profiles, {
        folderExists: (folder) => !!this.app.vault.getAbstractFileByPath(normalizePath(folder))
      }));
    }
    return this.remember(fingerprint, schemaResult.schema, rulesResult.profiles, diagnostics);
  }

  private remember(fingerprint: string, schema: OntologySchema | undefined, profiles: RuleProfile[], diagnostics: OntologyDiagnostic[]): OntologyState {
    const status = diagnostics.some((item) => item.severity === "error") ? "error" : diagnostics.length ? "warning" : "valid";
    const state: OntologyState = { status, loadedAt: Date.now(), schema, profiles, diagnostics };
    this.cached = { fingerprint, state };
    return state;
  }
}
