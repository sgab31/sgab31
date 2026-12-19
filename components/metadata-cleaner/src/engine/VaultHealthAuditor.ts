import type { App } from "obsidian";
import { classifierApplies, getApplicableProfiles, normalizeMetadata, ruleApplies } from "@sgab31/sga-ontology-core";
import type { MetadataCleanerSettings } from "../settings/defaults";
import { VERSION } from "../settings/defaults";
import { CleaningReport, type VaultHealthSummary } from "../report/CleaningReport";
import { ReportSeverity } from "../report/ReportSeverity";
import { YamlService } from "../yaml/YamlService";
import { OntologyService } from "../ontology/OntologyService";

export class VaultHealthAuditor {
  constructor(private app: App, private yaml: YamlService, private ontology: OntologyService, private settings: MetadataCleanerSettings) {}

  updateSettings(settings: MetadataCleanerSettings): void { this.settings = settings; }

  async analyze(): Promise<CleaningReport> {
    const startedAt = Date.now();
    const files = this.app.vault.getMarkdownFiles().filter((file) => !this.isExcluded(file.path));
    const report = new CleaningReport(VERSION, "health", "vault complet", files.length, 0, files.length - files.length, 0, 0, files.map((file) => file.path));
    const summary: VaultHealthSummary = {
      analyzed: files.length, compliant: 0, withoutYaml: 0, missingProperties: 0, unknownProperties: 0,
      invalidValues: 0, unknownTypes: 0, unknownStatuses: 0, malformedLists: 0,
      availableRenames: 0, applicableRules: 0, conflicts: 0, warnings: 0, errors: 0
    };
    const state = await this.ontology.load();
    for (const diagnostic of state.diagnostics) {
      if (diagnostic.severity === "error") summary.errors += 1; else summary.warnings += 1;
      report.add({
        filePath: diagnostic.filePath ?? this.settings.schemaPath, group: "errors", kind: diagnostic.severity === "error" ? "error" : "conflict",
        action: diagnostic.message, message: diagnostic.message, property: diagnostic.property,
        severity: diagnostic.severity === "error" ? ReportSeverity.Error : ReportSeverity.Warning,
        sourceRule: diagnostic.rule ?? diagnostic.code
      });
    }
    if (!state.schema) {
      report.health = summary; report.errors = summary.errors; report.elapsedMs = Date.now() - startedAt; return report;
    }

    for (const file of files) {
      let fileHasIssue = false;
      try {
        const content = await this.app.vault.read(file);
        const split = this.yaml.split(content);
        if (!split.hasFrontmatter) { summary.withoutYaml += 1; fileHasIssue = true; this.add(report, file.path, "Note sans frontmatter YAML", "frontmatter"); }
        for (const warning of split.warnings) { summary.warnings += 1; fileHasIssue = true; this.add(report, file.path, warning.message, warning.field, warning.source); }
        const applicable = getApplicableProfiles(state.profiles, file.path);
        const descriptor = { path: file.path, basename: file.basename, ctime: file.stat.ctime, mtime: file.stat.mtime };
        summary.applicableRules += applicable.reduce((total, profile) => total
          + (profile.rules ?? []).filter((rule) => ruleApplies(rule, file.path)).length
          + (profile.classifiers ?? []).filter((classifier) => classifierApplies(classifier, descriptor)).length, 0);
        const result = normalizeMetadata(split.yaml, state.schema, state.profiles, descriptor, { unknownPolicy: "report" });
        for (const change of result.changes) {
          fileHasIssue = true;
          if (change.kind === "rename") summary.availableRenames += 1;
          if (change.source === "schema.required/defaults") summary.missingProperties += 1;
          if (change.source === "schema.lists") summary.malformedLists += 1;
          this.add(report, file.path, `Correction disponible : ${change.source}`, change.property, change.source);
        }
        for (const diagnostic of result.diagnostics) {
          fileHasIssue = true;
          summary.conflicts += 1;
          if (diagnostic.code === "metadata.unknown-property") summary.unknownProperties += 1;
          if (diagnostic.code === "metadata.invalid-enum") {
            summary.invalidValues += 1;
            if (diagnostic.property === "type") summary.unknownTypes += 1;
            if (diagnostic.property === "statut") summary.unknownStatuses += 1;
          }
          if (diagnostic.code === "metadata.list-malformed") summary.malformedLists += 1;
          this.add(report, file.path, diagnostic.message, diagnostic.property ?? "(général)", diagnostic.code);
        }
        if (!fileHasIssue) summary.compliant += 1;
      } catch (error) {
        summary.errors += 1; fileHasIssue = true;
        report.add({ filePath: file.path, group: "errors", kind: "error", action: "Erreur d'audit", message: error instanceof Error ? error.message : String(error), severity: ReportSeverity.Error });
      }
    }
    report.health = summary;
    report.errors = summary.errors;
    report.affected = new Set(report.entries.map((entry) => entry.filePath)).size;
    report.elapsedMs = Date.now() - startedAt;
    return report;
  }

  private add(report: CleaningReport, filePath: string, action: string, property: string, source = "audit du vault"): void {
    report.add({ filePath, group: "health", kind: "health", action, property, severity: ReportSeverity.Warning, sourceRule: source });
  }

  private isExcluded(path: string): boolean {
    const folders = [this.settings.rulesFolder, this.settings.reportsFolder, this.settings.backupsFolder, ...this.settings.excludedFolders];
    return path.endsWith(".rules.md") || folders.some((folder) => path === folder || path.startsWith(`${folder.replace(/\/$/, "")}/`));
  }
}
