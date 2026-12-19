import { parseYaml, TFile, type App } from "obsidian";
import { DEFAULT_SETTINGS } from "../settings/defaults";
import type { RuleSet } from "../types";

export class RuleSetLoader {
  constructor(private app: App) {}

  async load(): Promise<RuleSet[]> {
    const folder = DEFAULT_SETTINGS.rulesFolder;
    const files = this.app.vault
      .getMarkdownFiles()
      .filter((file) => file.path.startsWith(`${folder}/`) && file.name.endsWith(".rules.md"));
    const ruleSets: RuleSet[] = [];

    for (const file of files) {
      const ruleSet = await this.loadFile(file);
      if (ruleSet && ruleSet.enabled !== false) ruleSets.push(ruleSet);
    }

    return ruleSets.sort((a, b) => a.priority - b.priority);
  }

  private async loadFile(file: TFile): Promise<RuleSet | undefined> {
    const raw = await this.app.vault.read(file);
    const parsed = parseYaml(this.extractYamlBlock(raw)) ?? {};
    if (!parsed || typeof parsed !== "object") return undefined;

    const record = parsed as Record<string, unknown>;
    const name = file.basename.replace(/\.rules$/i, "");
    return {
      ...record,
      __name: String(record.name ?? name),
      __path: file.path,
      priority: Number(record.priority ?? this.priorityForName(name))
    } as RuleSet;
  }

  private extractYamlBlock(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("---")) return raw;

    const end = trimmed.indexOf("\n---", 3);
    if (end === -1) return raw;
    return trimmed.slice(3, end).trim();
  }

  private priorityForName(name: string): number {
    if (/global/i.test(name)) return 0;
    return 100;
  }
}
