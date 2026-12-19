import { TFile, TFolder, type App } from "obsidian";
import type { ClassifierDefinition, CleanerChange, ProcessContext, RuleDefinition, RuleSet, RuleSetSpec } from "../types";
import { DEFAULT_SCHEMA } from "../settings/defaults";
import { asList, uniqueList, isEmpty } from "../utils/value";
import type { RuleActionRegistry } from "../rules/RuleActionRegistry";

export class Pipeline {
  constructor(private registry: RuleActionRegistry, private app: App) {}

  async run(ctx: ProcessContext, ruleSets: RuleSet[] = []): Promise<void> {
    this.applyRenames(ctx);
    this.normalizeLists(ctx);
    this.applyRules(ctx, ruleSets);
    await this.applyEnrichment(ctx);
    this.applyDefaultRequired(ctx);
    this.validate(ctx);
  }

  private change(ctx: ProcessContext, change: CleanerChange): void {
    ctx.changes.push(change);
  }

  private applyRenames(ctx: ProcessContext): void {
    for (const [from, to] of Object.entries(DEFAULT_SCHEMA.renames)) {
      if (Object.prototype.hasOwnProperty.call(ctx.yaml, from)) {
        ctx.yaml[to] = ctx.yaml[from];
        delete ctx.yaml[from];
        this.change(ctx, {
          group: "renames",
          kind: "rename",
          label: `propriété renommée : ${from} -> ${to}`,
          field: to,
          oldField: from,
          newField: to,
          before: ctx.yaml[to],
          after: ctx.yaml[to]
        });
      }
    }
  }

  private normalizeLists(ctx: ProcessContext): void {
    for (const field of DEFAULT_SCHEMA.lists) {
      if (Object.prototype.hasOwnProperty.call(ctx.yaml, field)) {
        const before = ctx.yaml[field];
        const after = uniqueList(asList(before));
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          ctx.yaml[field] = after;
          this.change(ctx, { group: "normalization", kind: "normalize", label: `liste normalisée : ${field}`, field, before, after });
        }
      }
    }
  }

  private applyDefaultRequired(ctx: ProcessContext): void {
    const pad = (n: number) => String(n).padStart(2, "0");
    const stamp = (time: number) => {
      const date = new Date(time);
      return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${String(date.getFullYear()).slice(-2)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    };
    const defaults: Record<string, unknown> = { création: stamp, modification: stamp, type: "", domaine: "" };

    for (const field of DEFAULT_SCHEMA.required) {
      if (!Object.prototype.hasOwnProperty.call(ctx.yaml, field)) {
        const after =
          field === DEFAULT_SCHEMA.required[0]
            ? stamp(ctx.file.stat.ctime)
            : field === DEFAULT_SCHEMA.required[1]
              ? stamp(ctx.file.stat.mtime)
              : defaults[field] ?? "";
        ctx.yaml[field] = after;
        const label = isEmpty(after)
          ? `champ obligatoire ajouté mais non renseigné : ${field}`
          : `champ obligatoire ajouté : ${field}`;
        this.change(ctx, { group: "defaults", kind: "add", label, field, before: undefined, after });
      }
    }
  }

  private async applyEnrichment(ctx: ProcessContext): Promise<void> {
    this.enrichDomain(ctx);
    await this.enrichUp(ctx);
  }

  private enrichDomain(ctx: ProcessContext): void {
    if (!isEmpty(ctx.yaml.domaine)) return;

    const domain = this.inferDomain(ctx.file.path);
    if (domain) {
      ctx.yaml.domaine = domain;
      this.change(ctx, {
        group: "enrichment",
        kind: "add",
        label: `domaine déduit depuis le chemin : ${domain}`,
        field: "domaine",
        before: undefined,
        after: domain
      });
      return;
    }

    ctx.conflicts.push({
      field: "domaine",
      message: "domaine ajouté mais laissé vide : aucune règle applicable",
      source: "enrichissement prudent"
    });
  }

  private inferDomain(filePath: string): string {
    const folders = filePath.split("/").slice(0, -1);
    const topParent = this.topParentFolderUnderCentralMocRoot(folders);
    return topParent ? this.slug(topParent) : "";
  }

  private enrichSubType(ctx: ProcessContext): void {
    if (!isEmpty(ctx.yaml.sous_type)) return;

    const folders = ctx.file.path.split("/").slice(0, -1).map((folder) => folder.toLowerCase());
    const basename = ctx.file.basename.toLowerCase();
    const folderRules: Array<[RegExp, string]> = [
      [/cuisine/, "recette"],
      [/hypnose/, "technique"],
      [/informatique|photo|photographie/, "documentation"],
      [/jardin/, "fiche-pratique"]
    ];
    const filenameRules: Array<[RegExp, string]> = [
      [/guide/, "guide"],
      [/proc[eé]dure/, "procédure"],
      [/checklist/, "checklist"],
      [/(^|[\s_-])cr($|[\s_-])|compte[-\s]?rendu/, "compte-rendu"],
      [/astuce/, "astuce"]
    ];

    let value = "";
    for (const [pattern, after] of folderRules) {
      if (folders.some((folder) => pattern.test(folder))) {
        value = after;
        break;
      }
    }

    if (!value) {
      for (const [pattern, after] of filenameRules) {
        if (pattern.test(basename)) {
          value = after;
          break;
        }
      }
    }

    if (!value) {
      const type = String(ctx.yaml.type ?? "");
      if (type === "connaissance") value = "référence";
      if (type === "projet") value = "projet";
    }

    if (value) {
      ctx.yaml.sous_type = value;
      this.change(ctx, {
        group: "enrichment",
        kind: "add",
        label: `sous-type déduit : ${value}`,
        field: "sous_type",
        before: undefined,
        after: value
      });
      return;
    }

    ctx.conflicts.push({
      field: "sous_type",
      message: "sous-type non renseigné : aucun indice fiable",
      source: "enrichissement prudent"
    });
  }

  private enrichAliases(ctx: ProcessContext): void {
    const before = asList(ctx.yaml.aliases).map((value) => String(value));
    const title = String(ctx.yaml.titre ?? "").trim();
    const candidates = this.aliasCandidates(ctx.file.basename).filter((alias) => alias && alias !== title);
    const after = uniqueList([...before, ...candidates.slice(0, 3)]).map((value) => String(value));
    if (JSON.stringify(before) === JSON.stringify(after)) return;

    ctx.yaml.aliases = after;
    const added = after.filter((alias) => !before.includes(alias));
    for (const alias of added) {
      this.change(ctx, {
        group: "enrichment",
        kind: "add",
        label: `alias ajouté : ${alias}`,
        field: "aliases",
        before,
        after
      });
    }
  }

  private aliasCandidates(basename: string): string[] {
    const cleaned = basename.replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
    const withoutDate = cleaned.replace(/^\d{4}-\d{2}-\d{2}\s*[-–—]\s*/, "").trim();
    const withoutCode = cleaned.replace(/^[A-Z0-9]{2,}\s*[-–—]\s*/, "").trim();
    const withoutSeparators = cleaned.replace(/\s*[-–—]\s*/g, " - ").trim();
    return uniqueList([cleaned, withoutDate, withoutCode, withoutSeparators].filter(Boolean)).map((value) => String(value));
  }

  private enrichTags(ctx: ProcessContext): void {
    const before = asList(ctx.yaml.tags).map((value) => String(value));
    const candidates = [
      ctx.yaml.type,
      ctx.yaml.domaine,
      ctx.yaml.sous_type,
      ...ctx.file.path.split("/").slice(0, -1),
      ...ctx.file.basename.split(/[\s_-]+/)
    ]
      .map((value) => this.tagSlug(String(value ?? "")))
      .filter((tag) => tag && !this.isStopTag(tag) && tag.length <= 32);
    const after = uniqueList([...before, ...candidates.slice(0, 5)]).map((value) => String(value));
    if (JSON.stringify(before) === JSON.stringify(after)) return;

    ctx.yaml.tags = after;
    const added = after.filter((tag) => !before.includes(tag));
    for (const tag of added) {
      this.change(ctx, {
        group: "enrichment",
        kind: "add",
        label: `tag ajouté : ${tag}`,
        field: "tags",
        before,
        after
      });
    }
  }

  private async enrichUp(ctx: ProcessContext): Promise<void> {
    const before = asList(ctx.yaml.up).map((value) => String(value));
    const parents = this.findExistingParentNotes(ctx.file);

    if (!parents.length) {
      if (before.length) return;

      ctx.conflicts.push({
        field: "up",
        message: "up non renseigné : aucun MOC ni folder note fiable trouvé",
        source: "enrichissement prudent"
      });
      return;
    }

    const links = parents.map((parent) => `[[${this.linkTarget(parent.file)}]]`);
    const after = uniqueList([...before, ...links]).map((value) => String(value));
    if (JSON.stringify(before) === JSON.stringify(after)) return;

    ctx.yaml.up = after;
    const added = after.filter((link) => !before.includes(link));
    for (const link of added) {
      const parent = parents.find((candidate) => `[[${this.linkTarget(candidate.file)}]]` === link);
      const source = parent?.kind === "moc" ? "MOC correspondant" : "folder note du dossier";
      this.change(ctx, {
        group: "enrichment",
        kind: "add",
        label: `up ajouté depuis ${source} : ${link}`,
        field: "up",
        before,
        after: ctx.yaml.up
      });
    }
  }

  private findExistingParentNotes(file: TFile): Array<{ file: TFile; kind: "moc" | "folder-note" }> {
    const parents: Array<{ file: TFile; kind: "moc" | "folder-note" }> = [];
    const seen = new Set<string>();
    const mocParent = this.findTopParentMoc(file) ?? this.findNearestMoc(file);
    const folderNoteParent = this.findCurrentFolderNote(file);

    for (const parent of [
      mocParent ? { file: mocParent, kind: "moc" as const } : undefined,
      folderNoteParent ? { file: folderNoteParent, kind: "folder-note" as const } : undefined
    ]) {
      if (!parent || seen.has(parent.file.path)) continue;
      parents.push(parent);
      seen.add(parent.file.path);
    }

    return parents;
  }

  private findTopParentMoc(file: TFile): TFile | undefined {
    const folders = file.path.split("/").slice(0, -1);
    const topParentFolder = this.topParentFolderUnderCentralMocRoot(folders);
    if (!topParentFolder || topParentFolder === "_MOC") return undefined;

    const rootIndex = this.findCentralMocRootIndex(folders);
    const rootPath = folders.slice(0, rootIndex + 1).join("/");
    const centralMocFolder = rootPath ? `${rootPath}/_MOC` : "_MOC";
    return this.firstExistingFile(centralMocFolder, [`MOC - ${topParentFolder}.md`, `${topParentFolder}.md`], file);
  }

  private topParentFolderUnderCentralMocRoot(folders: string[]): string {
    const rootIndex = this.findCentralMocRootIndex(folders);
    if (rootIndex < 0 || rootIndex + 1 >= folders.length) return "";
    return folders[rootIndex + 1];
  }

  private findCentralMocRootIndex(folders: string[]): number {
    for (let index = 0; index < folders.length; index += 1) {
      const rootPath = folders.slice(0, index + 1).join("/");
      if (this.app.vault.getAbstractFileByPath(`${rootPath}/_MOC`) instanceof TFolder) return index;
    }
    return -1;
  }

  private findNearestMoc(file: TFile): TFile | undefined {
    const folders = file.path.split("/").slice(0, -1);
    for (let depth = folders.length; depth > 0; depth -= 1) {
      const folder = folders.slice(0, depth).join("/");
      const found = this.firstExistingFile(folder, ["_MOC.md", "MOC.md", "Index.md", "Accueil.md"], file);
      if (found) return found;
    }
    return undefined;
  }

  private findCurrentFolderNote(file: TFile): TFile | undefined {
    const folders = file.path.split("/").slice(0, -1);
    const folder = folders.join("/");
    const folderName = folders[folders.length - 1];
    if (!folder || !folderName) return undefined;
    return this.firstExistingFile(folder, [`${folderName}.md`], file);
  }

  private firstExistingFile(folder: string, candidates: string[], currentFile: TFile): TFile | undefined {
    for (const candidate of candidates) {
      const found = this.app.vault.getAbstractFileByPath(`${folder}/${candidate}`);
      if (found instanceof TFile && found.path !== currentFile.path) return found;
    }
    return undefined;
  }

  private linkTarget(file: TFile): string {
    return file.path.replace(/\.md$/i, "");
  }

  private slug(value: string): string {
    return value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/^\d+[_\s.-]*/, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  private tagSlug(value: string): string {
    return this.slug(value).replace(/-+/g, "-");
  }

  private isTechnicalFolder(folder: string): boolean {
    return !folder || /^\d+$/.test(folder) || folder.startsWith(".") || /^99_TOOLS$/i.test(folder);
  }

  private isStopTag(tag: string): boolean {
    return new Set(["le", "la", "les", "de", "des", "du", "un", "une", "et", "ou", "pour", "avec", "sans", "note", "fichier", "nouveau", "test"]).has(tag);
  }

  private applyRules(ctx: ProcessContext, ruleSets: RuleSet[]): void {
    for (const ruleSet of ruleSets) {
      for (const rule of ruleSet.rules ?? []) {
        if (!this.targetApplies(rule, ctx.file.path)) continue;

        for (const [field, spec] of Object.entries(rule.set ?? {})) {
          const normalized = this.normalizeSpec(spec);
          this.exec(ctx, normalized.mode, field, normalized.value, rule.name ?? ruleSet.__name);
        }
      }

      this.applyClassifiers(ctx, ruleSet);
    }
  }

  private applyClassifiers(ctx: ProcessContext, ruleSet: RuleSet): void {
    for (const classifier of ruleSet.classifiers ?? []) {
      if (!this.classifierMatches(classifier, ctx.file.path, ctx.file.basename)) continue;

      for (const [field, value] of Object.entries(classifier.then ?? {})) {
        this.exec(ctx, classifier.mode ?? "replace", field, value, classifier.name ?? ruleSet.__name);
      }
    }
  }

  private classifierMatches(classifier: ClassifierDefinition, filePath: string, basename: string): boolean {
    const condition = classifier.if ?? {};

    if (condition.folder && !filePath.includes(condition.folder)) return false;

    const filenameContains = Array.isArray(condition.filenameContains)
      ? condition.filenameContains
      : condition.filenameContains
        ? [condition.filenameContains]
        : [];

    if (filenameContains.length && !filenameContains.some((text) => basename.toLowerCase().includes(String(text).toLowerCase()))) {
      return false;
    }

    return true;
  }

  private targetApplies(rule: RuleDefinition, filePath: string): boolean {
    const folder = rule.target?.folder;
    if (!folder) return true;

    if (rule.target?.recursive === false) {
      return filePath.split("/").slice(0, -1).join("/") === folder;
    }

    return filePath.startsWith(`${folder}/`);
  }

  private normalizeSpec(spec: RuleSetSpec | string | number | boolean | null): { mode: string; value: unknown } {
    if (spec && typeof spec === "object" && !Array.isArray(spec)) {
      const { mode = "replace", value, ...config } = spec as RuleSetSpec & Record<string, unknown>;
      return { mode, value: Object.keys(config).length ? { ...config, value } : value };
    }

    return { mode: "replace", value: spec };
  }

  private exec(ctx: ProcessContext, mode: string, field: string, value: unknown, ruleName: string): void {
    const result = this.registry.execute(mode, { field, value, yaml: ctx.yaml, file: ctx.file, ruleName });
    if (result.changed) {
      this.change(ctx, {
        group: "rules",
        kind: result.before === undefined ? "add" : "update",
        label: `${ruleName} : ${result.label ?? field}`,
        field,
        before: result.before,
        after: result.after,
        ruleName
      });
    }
  }

  private validate(ctx: ProcessContext): void {
    for (const field of DEFAULT_SCHEMA.required) {
      if (isEmpty(ctx.yaml[field])) {
        ctx.conflicts.push({ field, message: `champ obligatoire vide : ${field}`, before: ctx.yaml[field], source: "validation finale" });
      }
    }
  }
}
