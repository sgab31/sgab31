import { parseYaml } from "obsidian";
import { DEFAULT_SCHEMA } from "../settings/defaults";
import { renderMarkdownWithFrontmatter, serializeFrontmatterPreservingComments, type OntologySchema } from "@sgab31/sga-ontology-core";

export interface YamlWarning {
  field: string;
  message: string;
  source: string;
}

export interface YamlSplitResult {
  yaml: Record<string, unknown>;
  body: string;
  hasFrontmatter: boolean;
  warnings: YamlWarning[];
  normalizedFrontmatter?: string;
}

export class YamlService {
  split(content: string): YamlSplitResult {
    if (!content.startsWith("---")) return { yaml: {}, body: content, hasFrontmatter: false, warnings: [] };
    const end = content.indexOf("\n---", 3);
    if (end === -1) return { yaml: {}, body: content, hasFrontmatter: false, warnings: [] };
    const raw = content.slice(3, end).trim();
    const body = content.slice(end + 4);
    const repaired = this.repairCommonSyntax(raw);
    const normalized = this.removeDuplicateTopLevelKeys(repaired.yamlText);
    const yaml = normalized.yamlText ? (parseYaml(normalized.yamlText) ?? {}) : {};
    return { yaml, body, hasFrontmatter: true, warnings: [...repaired.warnings, ...normalized.warnings], normalizedFrontmatter: normalized.yamlText };
  }

  serialize(yaml: Record<string, unknown>, body: string, schema?: OntologySchema, originalFrontmatter?: string): string {
    const preserved = originalFrontmatter ? this.serializePreservingComments(yaml, originalFrontmatter) : undefined;
    if (preserved !== undefined) return renderMarkdownWithFrontmatter(preserved, body);
    const lines = ["---"];
    for (const [key, value] of Object.entries(yaml)) {
      const normalized = this.normalizeValue(value, (schema?.lists ?? DEFAULT_SCHEMA.lists).includes(key));
      if (Array.isArray(normalized)) {
        lines.push(`${key}:`);
        for (const item of normalized) lines.push(`  - ${this.formatScalar(item)}`);
      } else if (normalized === null || normalized === undefined) {
        lines.push(`${key}:`);
      } else {
        lines.push(`${key}: ${this.formatScalar(normalized)}`);
      }
    }
    lines.push("---");
    return `${lines.join("\n")}\n${body.startsWith("\n") ? body : "\n" + body}`;
  }

  private serializePreservingComments(yaml: Record<string, unknown>, originalFrontmatter: string): string | undefined {
    return serializeFrontmatterPreservingComments(yaml, originalFrontmatter);
  }

  private normalizeValue(value: unknown, preserveList = false): unknown {
    if (!Array.isArray(value)) return value;

    if (preserveList) {
      return value.map((item) => this.normalizeListItem(item));
    }

    const wikilink = this.wikilinkFromFlowArray(value);
    if (wikilink) return wikilink;

    return value.map((item) => this.normalizeValue(item));
  }

  private normalizeListItem(value: unknown): unknown {
    if (!Array.isArray(value)) return value;

    const wikilink = this.wikilinkFromSingleNestedText(value);
    if (wikilink) return wikilink;

    return this.normalizeValue(value);
  }

  private wikilinkFromFlowArray(value: unknown[]): string | undefined {
    return this.wikilinkFromSingleNestedText(value, 2);
  }

  private wikilinkFromSingleNestedText(value: unknown[], minDepth = 1): string | undefined {
    let current: unknown = value;
    let depth = 0;

    while (Array.isArray(current) && current.length === 1) {
      depth += 1;
      current = current[0];
    }

    if (depth >= minDepth && typeof current === "string" && current.trim()) {
      return `[[${current.trim()}]]`;
    }

    return undefined;
  }

  private formatScalar(value: unknown): string {
    if (typeof value !== "string") return String(value);
    if (this.needsQuoting(value)) return JSON.stringify(value);
    return value;
  }

  private needsQuoting(value: string): boolean {
    const trimmed = value.trim();
    return (
      trimmed !== value ||
      trimmed === "" ||
      trimmed.startsWith("[[") ||
      trimmed.startsWith("[") ||
      trimmed.startsWith("{") ||
      trimmed.includes(": ") ||
      trimmed.includes("#") ||
      trimmed.includes("\n")
    );
  }

  private repairCommonSyntax(raw: string): { yamlText: string; warnings: YamlWarning[] } {
    const warnings: YamlWarning[] = [];
    const lines = raw.split(/\r?\n/).map((line) => this.repairLine(line, warnings));
    return { yamlText: lines.join("\n"), warnings };
  }

  private repairLine(line: string, warnings: YamlWarning[]): string {
    const withoutTrailingSpace = line.replace(/[ \t\u00a0]+$/u, "");
    if (withoutTrailingSpace !== line) {
      warnings.push({
        field: this.fieldFromLine(line) ?? "(ligne)",
        message: "espace final YAML corrigible",
        source: "analyse YAML"
      });
    }

    const compact = /^(\s*)([A-Za-z0-9_\-\u00c0-\u00ff]+):(\S.*)$/u.exec(withoutTrailingSpace);
    if (compact) {
      warnings.push({
        field: compact[2],
        message: `espace manquant apres la cle YAML corrigible : ${compact[2]}`,
        source: "analyse YAML"
      });
      return this.repairScalar(`${compact[1]}${compact[2]}: ${compact[3]}`, warnings);
    }

    const bareTopLevelKey = /^([A-Za-z0-9_\-\u00c0-\u00ff]+)$/u.exec(withoutTrailingSpace);
    if (bareTopLevelKey) {
      warnings.push({
        field: bareTopLevelKey[1],
        message: `deux-points manquant apres la cle YAML corrigible : ${bareTopLevelKey[1]}`,
        source: "analyse YAML"
      });
      return `${bareTopLevelKey[1]}:`;
    }

    return this.repairScalar(withoutTrailingSpace, warnings);
  }

  private repairScalar(line: string, warnings: YamlWarning[]): string {
    const match = /^(\s*)([A-Za-z0-9_\-\u00c0-\u00ff]+):\s+(.+)$/u.exec(line);
    if (!match) return line;

    const [, indent, key, value] = match;
    const trimmed = value.trim();
    if (this.isQuoted(trimmed) || this.isStructuredYamlValue(trimmed)) return line;

    if (trimmed.startsWith("&") || trimmed.includes(": ")) {
      warnings.push({
        field: key,
        message: `valeur YAML non citee corrigible : ${key}`,
        source: "analyse YAML"
      });
      return `${indent}${key}: ${JSON.stringify(trimmed)}`;
    }

    return line;
  }

  private isQuoted(value: string): boolean {
    return (value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"));
  }

  private isStructuredYamlValue(value: string): boolean {
    return value === "{}" || value === "[]" || value.startsWith("{") || value.startsWith("[");
  }

  private fieldFromLine(line: string): string | undefined {
    return /^(\s*)([A-Za-z0-9_\-\u00c0-\u00ff]+):/u.exec(line)?.[2];
  }

  private removeDuplicateTopLevelKeys(raw: string): { yamlText: string; warnings: YamlWarning[] } {
    const lines = raw.split(/\r?\n/);
    const blocks: Array<{ key?: string; lines: string[] }> = [];
    const seen = new Map<string, number>();
    const duplicateKeys = new Set<string>();

    for (const line of lines) {
      const key = this.topLevelKey(line);
      if (key) {
        if (seen.has(key)) duplicateKeys.add(key);
        seen.set(key, blocks.length);
        blocks.push({ key, lines: [line] });
      } else if (blocks.length) {
        blocks[blocks.length - 1].lines.push(line);
      } else {
        blocks.push({ lines: [line] });
      }
    }

    if (!duplicateKeys.size) return { yamlText: raw, warnings: [] };

    const lastBlockByKey = new Map<string, number>();
    blocks.forEach((block, index) => {
      if (block.key) lastBlockByKey.set(block.key, index);
    });

    const yamlText = blocks
      .filter((block, index) => !block.key || lastBlockByKey.get(block.key) === index)
      .flatMap((block) => block.lines)
      .join("\n");

    return {
      yamlText,
      warnings: Array.from(duplicateKeys).map((field) => ({
        field,
        message: `clé YAML dupliquée corrigible : ${field}`,
        source: "analyse YAML"
      }))
    };
  }

  private topLevelKey(line: string): string | undefined {
    const match = /^([A-Za-z0-9_\-À-ÿ]+):(?:\s|$)/.exec(line);
    return match?.[1];
  }
}
