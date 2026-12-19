import { App, Modal, Notice, TFile } from "obsidian";

export interface ReportModalOptions {
  title: string;
  markdown: string;
  json?: string;
  reportPath?: string;
}

export class ReportModal extends Modal {
  constructor(app: App, private options: ReportModalOptions) {
    super(app);
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("sga-metadata-cleaner-report-modal");

    contentEl.createEl("h2", { text: this.options.title });

    const actions = contentEl.createDiv({ cls: "sga-metadata-cleaner-report-actions" });

    const copyButton = actions.createEl("button", { text: "Copier" });
    copyButton.onclick = async () => {
      await navigator.clipboard.writeText(this.options.markdown);
      new Notice("Rapport copié.");
    };

    if (this.options.json) {
      const copyJsonButton = actions.createEl("button", { text: "Copier JSON" });
      copyJsonButton.onclick = async () => {
        await navigator.clipboard.writeText(this.options.json!);
        new Notice("Rapport JSON copié.");
      };
    }

    if (this.options.reportPath) {
      const openButton = actions.createEl("button", { text: "Ouvrir le fichier" });
      openButton.onclick = async () => {
        const file = this.app.vault.getAbstractFileByPath(this.options.reportPath!);
        if (file instanceof TFile) await this.app.workspace.getLeaf(true).openFile(file);
        else new Notice("Fichier rapport introuvable.");
      };
    }

    const closeButton = actions.createEl("button", { text: "Fermer" });
    closeButton.onclick = () => this.close();

    contentEl.createEl("pre", { text: this.options.markdown });
  }
}
