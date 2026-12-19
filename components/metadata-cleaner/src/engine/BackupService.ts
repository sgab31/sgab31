import { normalizePath, TFile, type App } from "obsidian";
import type { FileReport, RunReport } from "../types";
import type { MetadataCleanerSettings } from "../settings/defaults";
import { VERSION } from "../settings/defaults";

interface BackupManifest {
  version: string;
  runId: string;
  createdAt: string;
  scope: string;
  files: Array<{ originalPath: string; backupPath: string }>;
}

export class BackupService {
  private pending = new Map<string, BackupManifest>();

  constructor(private app: App, private settings: MetadataCleanerSettings) {}

  updateSettings(settings: MetadataCleanerSettings): void { this.settings = settings; }

  createRunId(): string {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  }

  async createBackup(runId: string, file: TFile, content: string): Promise<void> {
    const backupPath = normalizePath(`${this.settings.backupsFolder}/${runId}/files/${file.path}`);
    await this.ensureFolder(backupPath.split("/").slice(0, -1).join("/"));
    await this.app.vault.adapter.write(backupPath, content);
    const manifest = this.pending.get(runId) ?? { version: VERSION, runId, createdAt: new Date().toISOString(), scope: "", files: [] };
    if (!manifest.files.some((entry) => entry.originalPath === file.path)) manifest.files.push({ originalPath: file.path, backupPath });
    this.pending.set(runId, manifest);
  }

  async finalizeManifest(runId: string, scope: string): Promise<void> {
    const manifest = this.pending.get(runId);
    if (!manifest || !manifest.files.length) return;
    manifest.scope = scope;
    const path = normalizePath(`${this.settings.backupsFolder}/${runId}/manifest.json`);
    await this.ensureFolder(path.split("/").slice(0, -1).join("/"));
    await this.app.vault.adapter.write(path, JSON.stringify(manifest, null, 2));
    this.pending.delete(runId);
  }

  async restoreLatest(): Promise<RunReport> {
    const start = Date.now();
    const runId = await this.findLatestRunId();
    if (!runId) return this.emptyRestoreReport(Date.now() - start);
    const manifestPath = normalizePath(`${this.settings.backupsFolder}/${runId}/manifest.json`);
    const reports: FileReport[] = [];
    try {
      const manifest = JSON.parse(await this.app.vault.adapter.read(manifestPath)) as BackupManifest;
      for (const entry of manifest.files) reports.push(await this.restoreEntry(runId, entry.originalPath, entry.backupPath));
    } catch (error) {
      reports.push({ path: manifestPath, changes: [], conflicts: [], errors: [`Manifeste illisible : ${error instanceof Error ? error.message : String(error)}`] });
    }
    return {
      version: VERSION, mode: "restore", scope: `sauvegarde : ${runId}`, analyzed: reports.length,
      affected: reports.filter((report) => report.changes.length > 0).length, ignored: 0,
      errors: reports.reduce((total, report) => total + report.errors.length, 0), files: reports, elapsedMs: Date.now() - start
    };
  }

  private async restoreEntry(runId: string, originalPath: string, backupPath: string): Promise<FileReport> {
    const report: FileReport = { path: originalPath, changes: [], conflicts: [], errors: [] };
    try {
      const content = await this.app.vault.adapter.read(backupPath);
      const existing = this.app.vault.getAbstractFileByPath(originalPath);
      await this.ensureFolder(originalPath.split("/").slice(0, -1).join("/"));
      if (existing instanceof TFile) await this.app.vault.modify(existing, content);
      else await this.app.vault.create(originalPath, content);
      report.changes.push({ group: "restore", kind: "restore", label: `fichier restauré depuis ${runId}`, field: "content", after: originalPath, ruleName: "restauration" });
    } catch (error) {
      report.errors.push(error instanceof Error ? error.message : String(error));
    }
    return report;
  }

  private async findLatestRunId(): Promise<string | undefined> {
    if (!(await this.app.vault.adapter.exists(this.settings.backupsFolder))) return undefined;
    const listing = await this.app.vault.adapter.list(this.settings.backupsFolder);
    const candidates: string[] = [];
    for (const folder of listing.folders) {
      const runId = folder.split("/").pop();
      if (runId && await this.app.vault.adapter.exists(normalizePath(`${folder}/manifest.json`))) candidates.push(runId);
    }
    return candidates.sort().pop();
  }

  private async ensureFolder(path: string): Promise<void> {
    const parts = normalizePath(path).split("/").filter(Boolean);
    let current = "";
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      if (!(await this.app.vault.adapter.exists(current))) await this.app.vault.adapter.mkdir(current);
    }
  }

  private emptyRestoreReport(elapsedMs: number): RunReport {
    return { version: VERSION, mode: "restore", scope: "aucune sauvegarde", analyzed: 0, affected: 0, ignored: 0, errors: 0, files: [], elapsedMs };
  }
}
