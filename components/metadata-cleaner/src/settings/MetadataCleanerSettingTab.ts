import { App, PluginSettingTab, Setting } from "obsidian";
import type SgaMetadataCleanerPlugin from "../core/Plugin";

export class MetadataCleanerSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: SgaMetadataCleanerPlugin) { super(app, plugin); }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Sga Metadata Cleaner" });
    containerEl.createEl("p", { text: "Le schéma et les règles du vault sont les sources actives. Ils ne sont jamais remplacés lors d'une mise à jour." });
    this.pathSetting("Chemin du schéma", "Fichier Schema.yaml actif.", "schemaPath");
    this.pathSetting("Dossier des règles", "Dossier contenant les fichiers *.rules.md.", "rulesFolder");
    this.pathSetting("Dossier des rapports", "Exports Markdown produits par les commandes.", "reportsFolder");
    this.pathSetting("Dossier des sauvegardes", "Sauvegardes avec manifeste avant correction.", "backupsFolder");

    new Setting(containerEl)
      .setName("Propriétés inconnues")
      .setDesc("La suppression automatique n'est jamais proposée.")
      .addDropdown((dropdown) => dropdown
        .addOption("keep", "Conserver")
        .addOption("report", "Conserver et signaler")
        .addOption("move-to-audit", "Déplacer vers la section d'audit")
        .setValue(this.plugin.settings.unknownPropertyPolicy)
        .onChange(async (value) => { this.plugin.settings.unknownPropertyPolicy = value as typeof this.plugin.settings.unknownPropertyPolicy; await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Dossiers exclus")
      .setDesc("Un chemin par ligne. Les audits et corrections les ignorent.")
      .addTextArea((text) => text
        .setValue(this.plugin.settings.excludedFolders.join("\n"))
        .onChange(async (value) => { this.plugin.settings.excludedFolders = value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean); await this.plugin.saveSettings(); }));

    new Setting(containerEl)
      .setName("Logs de diagnostic")
      .setDesc("Désactivés par défaut pour ne pas polluer la console.")
      .addToggle((toggle) => toggle.setValue(this.plugin.settings.debugLogs).onChange(async (value) => { this.plugin.settings.debugLogs = value; await this.plugin.saveSettings(); }));
  }

  private pathSetting(name: string, description: string, key: "schemaPath" | "rulesFolder" | "reportsFolder" | "backupsFolder"): void {
    new Setting(this.containerEl).setName(name).setDesc(description).addText((text) => text
      .setValue(this.plugin.settings[key])
      .onChange(async (value) => { this.plugin.settings[key] = value.trim(); await this.plugin.saveSettings(); }));
  }
}
