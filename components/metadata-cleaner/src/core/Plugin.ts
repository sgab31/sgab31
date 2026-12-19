import { App, Modal, Notice, Plugin, Setting, TFile, normalizePath } from "obsidian";
import { createContainer } from "./Container";
import type { ServiceRegistry } from "./ServiceRegistry";
import type { Cleaner, ChangeSelection } from "../engine/Cleaner";
import type { BackupService } from "../engine/BackupService";
import type { VaultHealthAuditor } from "../engine/VaultHealthAuditor";
import type { MarkdownReportWriter } from "../report/MarkdownReportWriter";
import type { JsonReportWriter } from "../report/JsonReportWriter";
import type { FileReport, RunReport } from "../types";
import type { OntologyService } from "../ontology/OntologyService";
import { CleaningReport } from "../report/CleaningReport";
import { ReportModal } from "../report/ReportModal";
import { DEFAULT_SETTINGS, type MetadataCleanerSettings, VERSION } from "../settings/defaults";
import { MetadataCleanerSettingTab } from "../settings/MetadataCleanerSettingTab";
import { CorrectionPreviewModal } from "../ui/CorrectionPreviewModal";
import { METADATA_CLEANER_VIEW, MetadataCleanerView } from "../ui/MetadataCleanerView";

export default class SgaMetadataCleanerPlugin extends Plugin {
  services!: ServiceRegistry;
  settings!: MetadataCleanerSettings;

  async onload(): Promise<void> {
    const stored = (await this.loadData()) as Partial<MetadataCleanerSettings> | null;
    this.settings = { ...DEFAULT_SETTINGS, ...stored, excludedFolders: [...(stored?.excludedFolders ?? DEFAULT_SETTINGS.excludedFolders)] };
    this.services = createContainer(this.app, this.settings);
    this.addSettingTab(new MetadataCleanerSettingTab(this.app, this));
    this.registerView(METADATA_CLEANER_VIEW, (leaf) => new MetadataCleanerView(leaf, this.services.get("ontologyService"), () => this.settings, () => this.auditVault()));
    this.addRibbonIcon("list-checks", "Ouvrir Sga Metadata Cleaner", () => this.openView());
    this.registerEvent(this.app.vault.on("modify", (file) => {
      if (file.path === this.settings.schemaPath || file.path.endsWith(".rules.md")) this.services.get<OntologyService>("ontologyService").invalidate();
    }));
    this.registerCommands();
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.services.get<OntologyService>("ontologyService").updateSettings(this.settings);
    this.services.get<Cleaner>("cleaner").updateSettings(this.settings);
    this.services.get<BackupService>("backupService").updateSettings(this.settings);
    this.services.get<VaultHealthAuditor>("vaultHealthAuditor").updateSettings(this.settings);
  }

  async auditVault(): Promise<void> {
    const report = await this.services.get<VaultHealthAuditor>("vaultHealthAuditor").analyze();
    await this.showCleaningReport(report, "Audit du vault", `Audit terminé : ${report.analyzed} note(s), ${report.health?.compliant ?? 0} conforme(s).`);
  }

  private registerCommands(): void {
    this.addCommand({ id: "open-control-center", name: "Ouvrir le centre de contrôle", callback: () => this.openView() });
    this.addCommand({ id: "verify-schema-rules-coherence", name: "Vérifier la cohérence du schéma et des règles", callback: () => this.verifyCoherence() });
    this.addCommand({ id: "audit-vault", name: "Auditer le vault", callback: () => this.auditVault() });
    this.addCommand({ id: "preview-active", name: "Prévisualiser la note active", callback: () => this.runActiveFile(false) });
    this.addCommand({ id: "apply-active", name: "Corriger la note active avec aperçu", callback: () => this.runActiveFile(true) });
    this.addCommand({ id: "preview-active-folder", name: "Prévisualiser le dossier actif avec sous-dossiers", callback: () => this.runActiveFolder(false, true) });
    this.addCommand({ id: "apply-active-folder", name: "Corriger le dossier actif avec aperçu", callback: () => this.runActiveFolder(true, true) });
    this.addCommand({ id: "preview-active-folder-flat", name: "Prévisualiser le dossier actif sans sous-dossiers", callback: () => this.runActiveFolder(false, false) });
    this.addCommand({ id: "apply-active-folder-flat", name: "Corriger le dossier actif sans sous-dossiers avec aperçu", callback: () => this.runActiveFolder(true, false) });
    this.addCommand({ id: "preview-vault", name: "Prévisualiser tout le vault", callback: () => this.runVault(false) });
    this.addCommand({ id: "apply-vault", name: "Corriger tout le vault avec aperçu et confirmation forte", callback: () => this.runVault(true) });
    this.addCommand({ id: "restore-latest", name: "Restaurer le dernier nettoyage", callback: () => this.restoreLatestCleaning() });
  }

  private async runActiveFile(apply: boolean): Promise<void> {
    const file = this.activeMarkdownFile();
    if (!file) return;
    const cleaner = this.services.get<Cleaner>("cleaner");
    const preview = await cleaner.previewFile(file);
    if (!apply) return this.showRunReport(preview, "Prévisualisation de la note");
    const selection = await this.chooseCorrections(preview);
    if (!selection) return;
    await this.showRunReport(await cleaner.applyFile(file, selection), "Correction de la note");
  }

  private async runActiveFolder(apply: boolean, recursive: boolean): Promise<void> {
    const active = this.activeMarkdownFile();
    if (!active) return;
    const folder = active.parent?.path ?? "";
    const files = this.app.vault.getMarkdownFiles().filter((file) => this.isInFolder(file, folder, recursive));
    const scope = `dossier ${recursive ? "avec" : "sans"} sous-dossiers : ${folder || "/"}`;
    const cleaner = this.services.get<Cleaner>("cleaner");
    const preview = await cleaner.previewFiles(files, scope);
    if (!apply) return this.showRunReport(preview, "Prévisualisation du dossier");
    const selection = await this.chooseCorrections(preview);
    if (!selection) return;
    await this.showRunReport(await cleaner.applyFiles(files, scope, selection), "Correction du dossier");
  }

  private async runVault(apply: boolean): Promise<void> {
    const files = this.app.vault.getMarkdownFiles();
    const cleaner = this.services.get<Cleaner>("cleaner");
    const preview = await cleaner.previewFiles(files, "vault complet");
    if (!apply) return this.showRunReport(preview, "Prévisualisation du vault");
    const selection = await this.chooseCorrections(preview);
    if (!selection || !(await this.confirmVaultApply(preview))) { new Notice("Correction globale annulée."); return; }
    await this.showRunReport(await cleaner.applyFiles(files, "vault complet", selection), "Correction du vault");
  }

  private async verifyCoherence(): Promise<void> {
    const state = await this.services.get<OntologyService>("ontologyService").load(true);
    const grouped = new Map<string, FileReport>();
    for (const diagnostic of state.diagnostics) {
      const path = diagnostic.filePath ?? this.settings.schemaPath;
      const file = grouped.get(path) ?? { path, changes: [], conflicts: [], errors: [] };
      const message = `${diagnostic.message}${diagnostic.suggestion ? ` Correction possible : ${diagnostic.suggestion}` : ""}`;
      if (diagnostic.severity === "error") file.errors.push(message);
      else file.conflicts.push({ field: diagnostic.property ?? "(général)", message, before: diagnostic.value, source: diagnostic.rule ?? diagnostic.code });
      grouped.set(path, file);
    }
    const report: RunReport = {
      version: VERSION, mode: "test", scope: "cohérence du schéma et des règles", analyzed: 1 + state.profiles.length,
      affected: grouped.size, ignored: 0, errors: state.diagnostics.filter((item) => item.severity === "error").length,
      files: Array.from(grouped.values()), elapsedMs: 0
    };
    await this.showRunReport(report, "Cohérence du schéma et des règles");
  }

  private async restoreLatestCleaning(): Promise<void> {
    const report = await this.services.get<BackupService>("backupService").restoreLatest();
    await this.showRunReport(report, "Restauration");
  }

  private async showRunReport(report: RunReport, title: string): Promise<void> {
    await this.showCleaningReport(CleaningReport.fromRunReport(report), title, `${title} : ${report.analyzed} note(s), ${report.affected} concernée(s), ${report.errors} erreur(s).`);
  }

  private async showCleaningReport(report: CleaningReport, title: string, notice: string): Promise<void> {
    const markdown = this.services.get<MarkdownReportWriter>("reportWriter").write(report);
    const json = this.services.get<JsonReportWriter>("jsonReportWriter").write(report);
    const paths = await this.writeReports(markdown, json);
    new ReportModal(this.app, { markdown, json, reportPath: paths.markdown, title }).open();
    new Notice(`${notice} Exports : ${paths.markdown} et ${paths.json}.`);
  }

  private async writeReports(markdown: string, json: string): Promise<{ markdown: string; json: string }> {
    await this.ensureFolder(this.settings.reportsFolder);
    const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "");
    const base = normalizePath(`${this.settings.reportsFolder}/rapport-${stamp}`);
    const markdownPath = `${base}.md`;
    const jsonPath = `${base}.json`;
    await this.app.vault.create(markdownPath, markdown);
    await this.app.vault.create(jsonPath, json);
    return { markdown: markdownPath, json: jsonPath };
  }

  private async ensureFolder(path: string): Promise<void> {
    const parts = normalizePath(path).split("/").filter(Boolean);
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      if (!(await this.app.vault.adapter.exists(current))) await this.app.vault.adapter.mkdir(current);
    }
  }

  private chooseCorrections(report: RunReport): Promise<ChangeSelection | undefined> {
    if (!report.files.some((file) => file.changes.length)) { new Notice("Aucune correction applicable."); return Promise.resolve(undefined); }
    return new Promise((resolve) => new CorrectionPreviewModal(this.app, report, resolve).open());
  }

  private confirmVaultApply(report: RunReport): Promise<boolean> { return new Promise((resolve) => new StrongConfirmModal(this.app, report, resolve).open()); }

  private activeMarkdownFile(): TFile | undefined {
    const file = this.app.workspace.getActiveFile();
    if (!(file instanceof TFile) || file.extension !== "md") { new Notice("Aucune note Markdown active."); return undefined; }
    return file;
  }

  private isInFolder(file: TFile, folder: string, recursive: boolean): boolean {
    const parent = file.parent?.path ?? "";
    return recursive ? !folder || file.path.startsWith(`${folder}/`) : parent === folder;
  }

  private async openView(): Promise<void> {
    let leaf = this.app.workspace.getLeavesOfType(METADATA_CLEANER_VIEW)[0];
    if (!leaf) { leaf = this.app.workspace.getRightLeaf(false) ?? this.app.workspace.getLeaf(true); await leaf.setViewState({ type: METADATA_CLEANER_VIEW, active: true }); }
    this.app.workspace.revealLeaf(leaf);
  }
}

class StrongConfirmModal extends Modal {
  private confirmed = false;
  private input?: HTMLInputElement;
  constructor(app: App, private report: RunReport, private resolve: (confirmed: boolean) => void) { super(app); }
  onOpen(): void {
    this.contentEl.empty();
    this.contentEl.createEl("h2", { text: "Confirmation forte" });
    this.contentEl.createEl("p", { text: `${this.report.analyzed} note(s) analysée(s), ${this.report.affected} concernée(s). Une sauvegarde avec manifeste sera créée avant chaque écriture.` });
    this.contentEl.createEl("p", { text: "Tapez exactement NORMALISER TOUT LE VAULT pour confirmer." });
    new Setting(this.contentEl).setName("Confirmation").addText((text) => { this.input = text.inputEl; text.setPlaceholder("NORMALISER TOUT LE VAULT"); });
    new Setting(this.contentEl).addButton((button) => button.setButtonText("Annuler").onClick(() => this.close())).addButton((button) => button.setButtonText("Corriger").setWarning().onClick(() => {
      if (this.input?.value !== "NORMALISER TOUT LE VAULT") { new Notice("Confirmation incorrecte."); return; }
      this.confirmed = true; this.close();
    }));
  }
  onClose(): void { this.contentEl.empty(); this.resolve(this.confirmed); }
}
