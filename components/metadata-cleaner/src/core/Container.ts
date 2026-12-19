import type { App } from "obsidian";
import { ServiceRegistry } from "./ServiceRegistry";
import { YamlService } from "../yaml/YamlService";
import { BackupService } from "../engine/BackupService";
import { Cleaner } from "../engine/Cleaner";
import { VaultHealthAuditor } from "../engine/VaultHealthAuditor";
import { MarkdownReportWriter } from "../report/MarkdownReportWriter";
import { JsonReportWriter } from "../report/JsonReportWriter";
import { OntologyService } from "../ontology/OntologyService";
import type { MetadataCleanerSettings } from "../settings/defaults";

export function createContainer(app: App, settings: MetadataCleanerSettings): ServiceRegistry {
  const services = new ServiceRegistry();
  const yaml = new YamlService();
  const ontology = new OntologyService(app, settings);
  const backupService = new BackupService(app, settings);
  const cleaner = new Cleaner(app, yaml, ontology, backupService, settings);
  const healthAuditor = new VaultHealthAuditor(app, yaml, ontology, settings);
  services.set("yaml", yaml);
  services.set("ontologyService", ontology);
  services.set("backupService", backupService);
  services.set("cleaner", cleaner);
  services.set("vaultHealthAuditor", healthAuditor);
  services.set("reportWriter", new MarkdownReportWriter());
  services.set("jsonReportWriter", new JsonReportWriter());
  return services;
}
