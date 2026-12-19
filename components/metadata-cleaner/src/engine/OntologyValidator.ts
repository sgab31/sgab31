import { parseYaml, TFile, type App } from "obsidian";
import { DEFAULT_SETTINGS } from "../settings/defaults";

export interface OntologyValidationResult {
  allowedTypes: Set<string>;
  typeAliases: Map<string, string>;
  errors: string[];
}

export class OntologyValidator {
  constructor(private app: App) {}

  async loadAllowedTypes(): Promise<OntologyValidationResult> {
    const file = this.app.vault.getAbstractFileByPath(DEFAULT_SETTINGS.schemaPath);
    if (!(file instanceof TFile)) return { allowedTypes: new Set(), typeAliases: new Map(), errors: [] };

    try {
      const raw = await this.app.vault.read(file);
      const schema = parseYaml(raw) ?? {};
      return { allowedTypes: this.extractTypes(schema), typeAliases: this.extractTypeAliases(schema), errors: [] };
    } catch (error) {
      return { allowedTypes: new Set(), typeAliases: new Map(), errors: [error instanceof Error ? error.message : String(error)] };
    }
  }

  isKnownType(value: unknown, allowedTypes: Set<string>, typeAliases: Map<string, string> = new Map()): boolean {
    if (!allowedTypes.size) return true;
    const type = this.asText(value);
    if (!type) return false;
    if (this.matchesAllowedType(type, allowedTypes)) return true;
    if (this.matchesAlias(type, allowedTypes, typeAliases)) return true;

    const primaryType = this.extractPrimaryType(type);
    return primaryType !== type && (this.matchesAllowedType(primaryType, allowedTypes) || this.matchesAlias(primaryType, allowedTypes, typeAliases));
  }

  asText(value: unknown): string {
    if (typeof value === "string") return value.trim();
    if (Array.isArray(value) && typeof value[0] === "string") return value[0].trim();
    return "";
  }

  private extractTypes(schema: unknown): Set<string> {
    const record = this.asRecord(schema);
    if (!record) return new Set();

    const enumTypes = this.toStringSet(this.asRecord(record.enums)?.type);
    if (enumTypes.size) return enumTypes;

    const explicitTypes = this.toStringSet(record.allowedTypes ?? record.allowed_types);
    if (explicitTypes.size) return explicitTypes;

    return new Set();
  }

  private extractTypeAliases(schema: unknown): Map<string, string> {
    const aliases = new Map<string, string>();
    const record = this.asRecord(schema);
    const aliasRecord = this.asRecord(record?.typeAliases ?? record?.type_aliases);
    if (!aliasRecord) return aliases;

    for (const [from, to] of Object.entries(aliasRecord)) {
      if (typeof to === "string" && from.trim() && to.trim()) aliases.set(from.trim(), to.trim());
    }

    return aliases;
  }

  private toStringSet(value: unknown): Set<string> {
    const values = new Set<string>();
    this.addTypeValues(value, values);
    return values;
  }

  private addTypeValues(value: unknown, types: Set<string>): void {
    if (!value) return;

    if (typeof value === "string") {
      types.add(value.trim());
      return;
    }

    if (Array.isArray(value)) {
      for (const item of value) this.addTypeValues(item, types);
      return;
    }

    const record = this.asRecord(value);
    if (!record) return;

    const namedType = ["name", "id", "value", "type"]
      .map((field) => record[field])
      .find((fieldValue) => typeof fieldValue === "string" && fieldValue.trim());

    if (typeof namedType === "string") {
      types.add(namedType.trim());
      return;
    }

    for (const key of Object.keys(record)) {
      if (key.trim()) types.add(key.trim());
    }
  }

  private asRecord(value: unknown): Record<string, unknown> | undefined {
    if (!value || Array.isArray(value) || typeof value !== "object") return undefined;
    return value as Record<string, unknown>;
  }

  private matchesAllowedType(type: string, allowedTypes: Set<string>): boolean {
    if (allowedTypes.has(type)) return true;
    const normalizedType = this.normalizeForCompare(type);
    return Array.from(allowedTypes).some((allowedType) => this.normalizeForCompare(allowedType) === normalizedType);
  }

  private matchesAlias(type: string, allowedTypes: Set<string>, typeAliases: Map<string, string>): boolean {
    const normalizedType = this.normalizeForCompare(type);
    for (const [alias, target] of typeAliases) {
      if (this.normalizeForCompare(alias) === normalizedType && this.matchesAllowedType(target, allowedTypes)) return true;
    }
    return false;
  }

  private extractPrimaryType(type: string): string {
    return type
      .split(/\s+-\s+/, 1)[0]
      .replace(/^\[\[/, "")
      .replace(/\]\]$/, "")
      .trim();
  }

  private normalizeForCompare(value: string): string {
    return value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");
  }
}
