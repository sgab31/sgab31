import type { ReportEntry } from "./ReportEntry";
import { ReportSeverity } from "./ReportSeverity";
import type { CleanerChange, RunReport } from "../types";

export interface VaultHealthSummary {
  analyzed: number;
  compliant: number;
  withoutYaml: number;
  missingProperties: number;
  unknownProperties: number;
  invalidValues: number;
  unknownTypes: number;
  unknownStatuses: number;
  malformedLists: number;
  availableRenames: number;
  applicableRules: number;
  conflicts: number;
  warnings: number;
  errors: number;
}

export class CleaningReport {
  constructor(
    public version = "",
    public mode: "preview" | "apply" | "test" | "health" | "restore" = "preview",
    public scope = "",
    public analyzed = 0,
    public affected = 0,
    public ignored = 0,
    public errors = 0,
    public elapsedMs = 0,
    public files: string[] = [],
    public entries: ReportEntry[] = [],
    public health?: VaultHealthSummary
  ) {}

  static fromRunReport(report: RunReport): CleaningReport {
    const entries: ReportEntry[] = [];

    for (const file of report.files) {
      for (const error of file.errors) {
        entries.push({
          filePath: file.path,
          group: "errors",
          kind: "error",
          action: "Erreur",
          message: error,
          severity: ReportSeverity.Error
        });
      }

      for (const conflict of file.conflicts) {
        entries.push({
          filePath: file.path,
          group: "conflicts",
          kind: "conflict",
          action: conflict.message,
          property: conflict.field,
          before: conflict.before,
          after: conflict.after,
          message: conflict.message,
          severity: ReportSeverity.Warning,
          sourceRule: conflict.source
        });
      }

      for (const change of file.changes) {
        entries.push(this.fromChange(file.path, change));
      }
    }

    return new CleaningReport(
      report.version,
      report.mode,
      report.scope,
      report.analyzed,
      report.affected,
      report.ignored,
      report.errors,
      report.elapsedMs,
      report.files.map((file) => file.path),
      entries
    );
  }

  private static fromChange(filePath: string, change: CleanerChange): ReportEntry {
    const isRename = change.kind === "rename";
    return {
      filePath,
      group: change.group,
      kind: change.kind,
      action: change.label,
      property: change.field,
      oldProperty: change.oldField,
      newProperty: change.newField,
      before: isRename ? undefined : change.before,
      after: isRename ? undefined : change.after,
      preservedValue: isRename ? change.after : undefined,
      severity: ReportSeverity.Info,
      sourceRule: change.ruleName
    };
  }

  add(entry: ReportEntry) {
    this.entries.push(entry);
  }

  get filePaths(): string[] {
    return Array.from(new Set([...this.files, ...this.entries.map((entry) => entry.filePath)]));
  }

  entriesForFile(filePath: string): ReportEntry[] {
    return this.entries.filter((entry) => entry.filePath === filePath);
  }
}
