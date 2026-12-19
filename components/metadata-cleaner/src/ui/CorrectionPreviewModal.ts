import { App, Modal, Notice } from "obsidian";
import type { ChangeSelection } from "../engine/Cleaner";
import type { CleanerChange, RunReport } from "../types";

class SetSelection implements ChangeSelection {
  constructor(private accepted: Set<string>) {}
  accepts(filePath: string, change: CleanerChange): boolean { return this.accepted.has(key(filePath, change.field)); }
}

export class CorrectionPreviewModal extends Modal {
  private accepted = new Set<string>();
  private resolved = false;
  private excludedFolders: string[] = [];

  constructor(app: App, private report: RunReport, private resolve: (selection?: ChangeSelection) => void) { super(app); }

  onOpen(): void {
    this.contentEl.empty();
    this.contentEl.addClass("sga-metadata-correction-preview");
    this.contentEl.createEl("h2", { text: "Prévisualisation des corrections" });
    this.contentEl.createEl("p", { text: `${this.report.analyzed} note(s) analysée(s), ${this.report.affected} concernée(s). Décochez les changements à exclure.` });

    const exclusion = this.contentEl.createEl("input", { type: "text", placeholder: "Exclure un dossier (chemin), puis Entrée" });
    exclusion.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || !exclusion.value.trim()) return;
      this.excludedFolders.push(exclusion.value.trim().replace(/\/$/, ""));
      exclusion.value = "";
      this.renderChanges(changesRoot);
    });

    const changesRoot = this.contentEl.createDiv({ cls: "sga-metadata-preview-list" });
    this.initializeAccepted();
    this.renderChanges(changesRoot);
    const actions = this.contentEl.createDiv({ cls: "sga-metadata-report-actions" });
    const all = actions.createEl("button", { text: "Tout accepter" });
    all.onclick = () => { this.initializeAccepted(); this.renderChanges(changesRoot); };
    const cancel = actions.createEl("button", { text: "Annuler" });
    cancel.onclick = () => this.close();
    const apply = actions.createEl("button", { text: "Appliquer la sélection", cls: "mod-cta" });
    apply.onclick = () => {
      if (!this.accepted.size) { new Notice("Aucune correction sélectionnée."); return; }
      this.resolved = true;
      this.resolve(new SetSelection(new Set(this.accepted)));
      this.close();
    };
  }

  onClose(): void {
    this.contentEl.empty();
    if (!this.resolved) this.resolve(undefined);
  }

  private initializeAccepted(): void {
    this.accepted.clear();
    for (const file of this.report.files) for (const change of file.changes) this.accepted.add(key(file.path, change.field));
  }

  private renderChanges(root: HTMLElement): void {
    root.empty();
    for (const file of this.report.files) {
      if (!file.changes.length || this.excludedFolders.some((folder) => file.path === folder || file.path.startsWith(`${folder}/`))) continue;
      const details = root.createEl("details");
      details.open = true;
      const summary = details.createEl("summary");
      const noteToggle = summary.createEl("input", { type: "checkbox" });
      noteToggle.checked = file.changes.some((change) => this.accepted.has(key(file.path, change.field)));
      summary.appendText(` ${file.path}`);
      noteToggle.onclick = (event) => event.stopPropagation();
      noteToggle.onchange = () => {
        for (const change of file.changes) noteToggle.checked ? this.accepted.add(key(file.path, change.field)) : this.accepted.delete(key(file.path, change.field));
        this.renderChanges(root);
      };
      for (const change of file.changes) {
        const row = details.createDiv({ cls: "sga-metadata-preview-change" });
        const toggle = row.createEl("input", { type: "checkbox" });
        const changeKey = key(file.path, change.field);
        toggle.checked = this.accepted.has(changeKey);
        toggle.onchange = () => toggle.checked ? this.accepted.add(changeKey) : this.accepted.delete(changeKey);
        const diff = row.createEl("code");
        diff.createSpan({ cls: "sga-metadata-before", text: `- ${change.oldField ?? change.field}: ${format(change.before)}` });
        diff.createEl("br");
        diff.createSpan({ cls: "sga-metadata-after", text: `+ ${change.newField ?? change.field}: ${format(change.after)}` });
      }
    }
  }
}

function key(filePath: string, field?: string): string { return `${filePath}\u0000${field ?? "(général)"}`; }
function format(value: unknown): string { return value === undefined ? "(absent)" : Array.isArray(value) ? `[${value.join(", ")}]` : String(value ?? "(vide)"); }
