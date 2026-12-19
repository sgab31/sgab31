import { ItemView, Notice, TFile, type WorkspaceLeaf } from "obsidian";
import { getApplicableProfiles } from "@sgab31/sga-ontology-core";
import type { MetadataCleanerSettings } from "../settings/defaults";
import type { OntologyService } from "../ontology/OntologyService";

export const METADATA_CLEANER_VIEW = "sga-metadata-cleaner-view";
type Tab = "Audit" | "Corrections" | "Schéma" | "Règles" | "Historique" | "Paramètres";

export class MetadataCleanerView extends ItemView {
  private active: Tab = "Audit";
  private readonly tabs: Tab[] = ["Audit", "Corrections", "Schéma", "Règles", "Historique", "Paramètres"];

  constructor(leaf: WorkspaceLeaf, private ontology: OntologyService, private settings: () => MetadataCleanerSettings, private runAudit: () => Promise<void>) { super(leaf); }
  getViewType(): string { return METADATA_CLEANER_VIEW; }
  getDisplayText(): string { return "Sga Metadata Cleaner"; }
  getIcon(): string { return "list-checks"; }

  async onOpen(): Promise<void> { await this.render(); }

  private async render(): Promise<void> {
    const root = this.containerEl.children[1] as HTMLElement;
    root.empty();
    root.addClass("sga-metadata-cleaner-view");
    root.createEl("h2", { text: "Sga Metadata Cleaner" });
    const nav = root.createDiv({ cls: "sga-metadata-tabs" });
    for (const tab of this.tabs) {
      const button = nav.createEl("button", { text: tab, cls: tab === this.active ? "is-active" : "" });
      button.onclick = async () => { this.active = tab; await this.render(); };
    }
    const content = root.createDiv({ cls: "sga-metadata-tab-content" });
    const state = await this.ontology.load();
    if (this.active === "Audit") this.renderAudit(content, state.status, state.diagnostics.length);
    if (this.active === "Corrections") this.renderCorrections(content);
    if (this.active === "Schéma") this.renderSchema(content, state);
    if (this.active === "Règles") this.renderRules(content, state);
    if (this.active === "Historique") await this.renderHistory(content);
    if (this.active === "Paramètres") this.renderSettings(content);
  }

  private renderAudit(root: HTMLElement, status: string, diagnosticCount: number): void {
    root.createEl("h3", { text: "Audit" });
    root.createEl("p", { text: `État de l'ontologie : ${status}. ${diagnosticCount} diagnostic(s).` });
    const button = root.createEl("button", { text: "Auditer le vault", cls: "mod-cta" });
    button.onclick = async () => { await this.runAudit(); };
  }

  private renderCorrections(root: HTMLElement): void {
    root.createEl("h3", { text: "Corrections" });
    root.createEl("p", { text: "Utilisez les commandes de la palette pour prévisualiser une note, un dossier ou le vault. Les traitements groupés ouvrent une sélection note par note et propriété par propriété." });
  }

  private renderSchema(root: HTMLElement, state: Awaited<ReturnType<OntologyService["load"]>>): void {
    root.createEl("h3", { text: "Schéma" });
    if (!state.schema) { root.createEl("p", { text: "Schéma indisponible." }); return; }
    this.list(root, "Obligatoires", state.schema.required);
    this.list(root, "Facultatives", state.schema.optional);
    this.list(root, "Listes", state.schema.lists);
    this.list(root, "Types principaux", state.schema.enums.type ?? []);
    this.list(root, "Statuts", state.schema.enums.statut ?? []);
    this.list(root, "Renommages", Object.entries(state.schema.renames).map(([from, to]) => `${from} → ${to}`));
    if (state.diagnostics.length) {
      root.createEl("h4", { text: "Erreurs de cohérence" });
      for (const diagnostic of state.diagnostics) this.diagnosticRow(root, diagnostic.message, diagnostic.filePath);
    }
  }

  private renderRules(root: HTMLElement, state: Awaited<ReturnType<OntologyService["load"]>>): void {
    root.createEl("h3", { text: "Règles" });
    const files = this.app.vault.getMarkdownFiles();
    for (const profile of state.profiles) {
      const details = root.createEl("details");
      details.createEl("summary", { text: `${profile.profileName} — ${profile.sourcePath}` });
      const folders = (profile.rules ?? []).map((rule) => rule.target?.folder ?? "tous les dossiers");
      const count = files.filter((file) => getApplicableProfiles([profile], file.path).length > 0).length;
      const specs = [...(profile.rules ?? []).flatMap((rule) => Object.values(rule.set ?? {})), ...(profile.classifiers ?? []).map((classifier) => ({ mode: classifier.mode ?? "replace" }))];
      const modes = specs.map((spec) => spec && typeof spec === "object" && !Array.isArray(spec) && "mode" in spec ? String(spec.mode ?? "replace") : "replace");
      const replaced = modes.filter((mode) => mode === "replace").length;
      const added = modes.length - replaced;
      const conflicts = state.diagnostics.filter((item) => item.filePath === profile.sourcePath).length;
      details.createEl("p", { text: `Dossiers : ${Array.from(new Set(folders)).join(", ")}. Notes concernées : ${count}. Ajouts/enrichissements : ${added}. Remplacements : ${replaced}. Conflits : ${conflicts}.` });
      for (const rule of profile.rules ?? []) details.createEl("p", { text: `${rule.name ?? "Règle"} : ${Object.keys(rule.set ?? {}).join(", ")}` });
    }
  }

  private async renderHistory(root: HTMLElement): Promise<void> {
    root.createEl("h3", { text: "Historique" });
    const folder = this.settings().backupsFolder;
    if (!(await this.app.vault.adapter.exists(folder))) { root.createEl("p", { text: "Aucune sauvegarde." }); return; }
    const listing = await this.app.vault.adapter.list(folder);
    this.list(root, "Sauvegardes disponibles", listing.folders.map((path) => path.split("/").pop() ?? path).sort().reverse());
  }

  private renderSettings(root: HTMLElement): void {
    root.createEl("h3", { text: "Paramètres" });
    const settings = this.settings();
    this.list(root, "Sources", [`Schéma : ${settings.schemaPath}`, `Règles : ${settings.rulesFolder}`, `Rapports : ${settings.reportsFolder}`, `Sauvegardes : ${settings.backupsFolder}`, `Politique inconnues : ${settings.unknownPropertyPolicy}`]);
    root.createEl("p", { text: "Les chemins sont modifiables dans les paramètres Obsidian du plugin." });
  }

  private list(root: HTMLElement, title: string, values: string[]): void {
    root.createEl("h4", { text: `${title} (${values.length})` });
    const list = root.createEl("ul");
    for (const value of values) list.createEl("li", { text: value });
  }

  private diagnosticRow(root: HTMLElement, message: string, filePath?: string): void {
    const row = root.createDiv({ cls: "sga-metadata-diagnostic" });
    row.createSpan({ text: message });
    if (!filePath) return;
    const button = row.createEl("button", { text: "Ouvrir" });
    button.onclick = async () => {
      const file = this.app.vault.getAbstractFileByPath(filePath);
      if (file instanceof TFile) await this.app.workspace.getLeaf(true).openFile(file);
      else new Notice(`Fichier introuvable : ${filePath}`);
    };
  }
}
