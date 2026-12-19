import { CleaningReport } from "./CleaningReport";
import type { ReportEntry } from "./ReportEntry";
import type { RunReport } from "../types";

const GROUP_LABELS: Record<string, string> = {
  errors: "Erreurs",
  conflicts: "Conflits",
  health: "Santé du vault",
  restore: "Restauration",
  renames: "Renommages",
  normalization: "Normalisation",
  enrichment: "Enrichissement",
  defaults: "Valeurs par défaut",
  rules: "Règles appliquées",
  validation: "Validation finale"
};

const GROUP_ORDER = ["errors", "conflicts", "health", "restore", "renames", "normalization", "defaults", "enrichment", "rules", "validation"];

function formatValue(value: unknown): string {
  if (value === undefined) return "(absent)";
  if (value === null || value === "") return "(vide)";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function modeLabel(mode: CleaningReport["mode"]): string {
  if (mode === "apply") return "application";
  if (mode === "restore") return "restauration";
  if (mode === "health") return "audit santé";
  return "audit sans modification";
}

export class MarkdownReportWriter {
  write(report: RunReport | CleaningReport): string {
    const cleaningReport = report instanceof CleaningReport ? report : CleaningReport.fromRunReport(report);
    let md = "# Rapport Sga Metadata Cleaner\n\n";
    md += this.renderSummary(cleaningReport);
    md += this.renderHealth(cleaningReport);
    md += this.renderProblemGroups(cleaningReport);
    md += this.renderDetails(cleaningReport);
    return md;
  }

  private renderSummary(report: CleaningReport): string {
    let md = "## Résumé\n\n";
    md += `| Champ | Valeur |\n`;
    md += `| --- | --- |\n`;
    md += `| Version | ${report.version} |\n`;
    md += `| Mode | ${modeLabel(report.mode)} |\n`;
    md += `| Portée | ${report.scope} |\n`;
    md += `| Notes analysées | ${report.analyzed} |\n`;
    md += `| Notes concernées | ${report.affected} |\n`;
    md += `| Notes ignorées | ${report.ignored} |\n`;
    md += `| Erreurs | ${report.errors} |\n`;
    md += `| Durée | ${report.elapsedMs} ms |\n\n`;
    return md;
  }

  private renderHealth(report: CleaningReport): string {
    if (!report.health) return "";

    let md = "## Audit santé du vault\n\n";
    md += `| Indicateur | Nombre |\n`;
    md += `| --- | ---: |\n`;
    md += `| Notes analysées | ${report.health.analyzed} |\n`;
    md += `| Notes sans YAML | ${report.health.withoutYaml} |\n`;
    md += `| Notes conformes | ${report.health.compliant} |\n`;
    md += `| Propriétés manquantes | ${report.health.missingProperties} |\n`;
    md += `| Propriétés inconnues | ${report.health.unknownProperties} |\n`;
    md += `| Valeurs invalides | ${report.health.invalidValues} |\n`;
    md += `| Types inconnus | ${report.health.unknownTypes} |\n`;
    md += `| Statuts inconnus | ${report.health.unknownStatuses} |\n`;
    md += `| Listes mal formées | ${report.health.malformedLists} |\n`;
    md += `| Renommages disponibles | ${report.health.availableRenames} |\n`;
    md += `| Règles applicables | ${report.health.applicableRules} |\n`;
    md += `| Conflits | ${report.health.conflicts} |\n`;
    md += `| Avertissements corrigibles | ${report.health.warnings} |\n`;
    md += `| Erreurs rencontrées | ${report.health.errors} |\n\n`;
    return md;
  }

  private renderProblemGroups(report: CleaningReport): string {
    const counts = new Map<string, number>();
    for (const entry of report.entries) {
      const group = GROUP_LABELS[entry.group] ?? entry.group;
      const key = `${group} — ${entry.action}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    if (!counts.size) return "## Regroupement par type\n\nAucun changement ou problème à signaler.\n\n";

    let md = "## Regroupement par type\n\n";
    md += `| Type | Occurrences |\n`;
    md += `| --- | ---: |\n`;
    for (const [label, count] of Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
      md += `| ${this.escapeTable(label)} | ${count} |\n`;
    }
    md += "\n";
    return md;
  }

  private renderDetails(report: CleaningReport): string {
    let md = "## Détail par note\n\n";

    for (const filePath of report.filePaths) {
      const groups = this.groupEntries(report.entriesForFile(filePath));
      if (!groups.length) continue;

      const entryCount = groups.reduce((total, [, entries]) => total + entries.length, 0);
      md += `<details>\n<summary>${filePath} (${entryCount})</summary>\n\n`;
      for (const [group, entries] of groups) {
        md += `### ${GROUP_LABELS[group] ?? group}\n\n`;
        for (const entry of entries) md += this.renderEntry(entry);
        md += "\n";
      }
      md += "</details>\n\n";
    }

    return md;
  }

  private groupEntries(entries: ReportEntry[]): Array<[string, ReportEntry[]]> {
    return GROUP_ORDER
      .map((group) => [group, entries.filter((entry) => entry.group === group)] as [string, ReportEntry[]])
      .filter(([, groupEntries]) => groupEntries.length > 0);
  }

  private renderEntry(entry: ReportEntry): string {
    if (entry.kind === "rename") {
      let md = `- ${entry.action}\n`;
      md += `  - ancienne propriété : ${entry.oldProperty ?? "(inconnue)"}\n`;
      md += `  - nouvelle propriété : ${entry.newProperty ?? entry.property ?? "(inconnue)"}\n`;
      md += `  - valeur conservée : ${formatValue(entry.preservedValue)}\n`;
      return md;
    }

    if (entry.kind === "error") {
      return `- ${entry.message ?? entry.action}\n`;
    }

    if (entry.kind === "conflict") {
      let md = `- ${entry.message ?? entry.action}\n`;
      if (entry.property) md += `  - champ : ${entry.property}\n`;
      if (entry.before !== undefined) md += `  - valeur : ${formatValue(entry.before)}\n`;
      if (entry.sourceRule) md += `  - source : ${entry.sourceRule}\n`;
      return md;
    }

    if (entry.kind === "health") {
      let md = `- ${entry.action}\n`;
      if (entry.property) md += `  - champ : ${entry.property}\n`;
      if (entry.before !== undefined) md += `  - valeur : ${formatValue(entry.before)}\n`;
      if (entry.sourceRule) md += `  - source : ${entry.sourceRule}\n`;
      return md;
    }

    let md = `- ${entry.action}\n`;
    if (entry.property) md += `  - champ : ${entry.property}\n`;
    md += `  - avant : ${formatValue(entry.before)}\n`;
    md += `  - après : ${formatValue(entry.after)}\n`;
    if (entry.sourceRule) md += `  - règle : ${entry.sourceRule}\n`;
    return md;
  }

  private escapeTable(value: string): string {
    return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
  }
}
