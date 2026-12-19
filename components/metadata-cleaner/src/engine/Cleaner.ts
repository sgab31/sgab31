import type { App, TFile } from "obsidian";
import { normalizeMetadata, type NormalizationChange, type OntologyDiagnostic, type OntologySchema, type RuleProfile } from "@sgab31/sga-ontology-core";
import type { MetadataCleanerSettings } from "../settings/defaults";
import { VERSION } from "../settings/defaults";
import type { CleanerChange, FileReport, RunReport } from "../types";
import { YamlService } from "../yaml/YamlService";
import { BackupService } from "./BackupService";
import { OntologyService } from "../ontology/OntologyService";

export interface ChangeSelection {
  accepts(filePath: string, change: CleanerChange): boolean;
}

export class Cleaner {
  constructor(
    private app: App,
    private yaml: YamlService,
    private ontology: OntologyService,
    private backupService: BackupService,
    private settings: MetadataCleanerSettings
  ) {}

  updateSettings(settings: MetadataCleanerSettings): void {
    this.settings = settings;
  }

  async previewFile(file: TFile): Promise<RunReport> {
    return this.processFiles([file], false, `note active : ${file.path}`);
  }

  async applyFile(file: TFile, selection?: ChangeSelection): Promise<RunReport> {
    return this.processFiles([file], true, `note active : ${file.path}`, selection);
  }

  async previewFiles(files: TFile[], scope: string): Promise<RunReport> {
    return this.processFiles(files, false, scope);
  }

  async applyFiles(files: TFile[], scope: string, selection?: ChangeSelection): Promise<RunReport> {
    return this.processFiles(files, true, scope, selection);
  }

  private async processFiles(files: TFile[], apply: boolean, scope: string, selection?: ChangeSelection): Promise<RunReport> {
    const startedAt = Date.now();
    const ontology = await this.ontology.load();
    const reports: FileReport[] = [];
    const eligible = files.filter((file) => !this.isExcluded(file.path));
    const runId = apply ? this.backupService.createRunId() : undefined;

    const fatalSchemaDiagnostics = ontology.diagnostics.filter((item) => item.severity === "error" && item.code.startsWith("schema."));
    if (!ontology.schema || (apply && fatalSchemaDiagnostics.length)) {
      const sourceDiagnostics = ontology.schema ? fatalSchemaDiagnostics : ontology.diagnostics;
      const messages = sourceDiagnostics.map((item) => this.formatDiagnostic(item));
      return {
        version: VERSION, mode: apply ? "apply" : "preview", scope, analyzed: 0, affected: 0,
        ignored: files.length, errors: Math.max(1, messages.length),
        files: [{ path: this.settings.schemaPath, changes: [], conflicts: [], errors: messages.length ? messages : ["Schéma indisponible."] }],
        elapsedMs: Date.now() - startedAt
      };
    }

    for (const file of eligible) reports.push(await this.processFile(file, apply, ontology.schema, ontology.profiles, runId, selection));
    if (apply && runId) await this.backupService.finalizeManifest(runId, scope);
    return {
      version: VERSION,
      mode: apply ? "apply" : "preview",
      scope,
      analyzed: reports.length,
      affected: reports.filter((report) => report.changes.length > 0 || report.conflicts.length > 0).length,
      ignored: files.length - eligible.length,
      errors: reports.reduce((total, report) => total + report.errors.length, 0),
      files: reports,
      elapsedMs: Date.now() - startedAt
    };
  }

  private async processFile(file: TFile, apply: boolean, schema: OntologySchema, profiles: RuleProfile[], runId?: string, selection?: ChangeSelection): Promise<FileReport> {
    const report: FileReport = { path: file.path, changes: [], conflicts: [], errors: [] };
    try {
      if (!(await this.app.vault.adapter.exists(file.path))) throw new Error("Fichier introuvable pendant le traitement.");
      const content = await this.app.vault.read(file);
      const split = this.yaml.split(content);
      for (const warning of split.warnings) report.conflicts.push({ field: warning.field, message: warning.message, source: warning.source });

      const result = normalizeMetadata(split.yaml, schema, profiles, {
        path: file.path,
        basename: file.basename,
        ctime: file.stat.ctime,
        mtime: file.stat.mtime
      }, {
        applyRules: true,
        addRequired: true,
        unknownPolicy: this.settings.unknownPropertyPolicy
      });
      report.changes.push(...result.changes.map((change) => this.toCleanerChange(change)));
      for (const diagnostic of result.diagnostics) report.conflicts.push(this.toConflict(diagnostic));

      if (apply) {
        const selectedMetadata = selection ? this.filterSelected(split.yaml, result.metadata, report.changes, file.path, selection) : result.metadata;
        const selectedChanges = selection ? report.changes.filter((change) => selection.accepts(file.path, change)) : report.changes;
        report.changes = selectedChanges;
        if (selectedChanges.length) {
          const next = this.yaml.serialize(selectedMetadata, split.body, schema, split.normalizedFrontmatter);
          if (next !== content) {
            await this.backupService.createBackup(runId ?? this.backupService.createRunId(), file, content);
            await this.app.vault.modify(file, next);
          }
        }
      }
    } catch (error) {
      report.errors.push(error instanceof Error ? error.message : String(error));
    }
    return report;
  }

  private filterSelected(original: Record<string, unknown>, normalized: Record<string, unknown>, changes: CleanerChange[], path: string, selection: ChangeSelection): Record<string, unknown> {
    const selected = new Set(changes.filter((change) => selection.accepts(path, change)).map((change) => change.field).filter((field): field is string => !!field));
    const result: Record<string, unknown> = { ...original };
    for (const change of changes) {
      if (!change.field || !selected.has(change.field)) continue;
      if (change.kind === "rename" && change.oldField) delete result[change.oldField];
      if (Object.prototype.hasOwnProperty.call(normalized, change.field)) result[change.field] = normalized[change.field];
      else delete result[change.field];
    }
    if (selected.has("__order")) {
      const ordered: Record<string, unknown> = {};
      for (const property of Object.keys(normalized)) if (Object.prototype.hasOwnProperty.call(result, property)) ordered[property] = result[property];
      for (const [property, value] of Object.entries(result)) if (!Object.prototype.hasOwnProperty.call(ordered, property)) ordered[property] = value;
      return ordered;
    }
    return result;
  }

  private toCleanerChange(change: NormalizationChange): CleanerChange {
    return {
      group: change.kind === "rename" ? "renames" : change.source.startsWith("schema.") ? "normalization" : "rules",
      kind: change.kind === "update" ? "update" : change.kind,
      label: `${change.source} : ${change.fromProperty ? `${change.fromProperty} → ` : ""}${change.property}`,
      field: change.property,
      oldField: change.fromProperty,
      newField: change.kind === "rename" ? change.property : undefined,
      before: change.before,
      after: change.after,
      ruleName: change.source
    };
  }

  private toConflict(diagnostic: OntologyDiagnostic) {
    return { field: diagnostic.property ?? "(général)", message: this.formatDiagnostic(diagnostic), before: diagnostic.value, source: diagnostic.rule ?? diagnostic.filePath ?? diagnostic.code };
  }

  private formatDiagnostic(diagnostic: OntologyDiagnostic): string {
    return `${diagnostic.message}${diagnostic.suggestion ? ` Correction possible : ${diagnostic.suggestion}` : ""}`;
  }

  private isExcluded(path: string): boolean {
    const excluded = [this.settings.rulesFolder, this.settings.reportsFolder, this.settings.backupsFolder, ...this.settings.excludedFolders];
    return path.endsWith(".rules.md") || excluded.some((folder) => path === folder || path.startsWith(`${folder.replace(/\/$/, "")}/`));
  }
}
