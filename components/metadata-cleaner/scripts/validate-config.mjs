import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import {
  loadRuleTexts,
  loadSchemaText,
  validateCoherence
} from "@sgab31/sga-ontology-core";

const [schemaPath, rulesFolder, explicitVaultRoot] = process.argv.slice(2);
if (!schemaPath || !rulesFolder) {
  console.error("Usage: npm run validate:config -- <Schema.yaml> <rules-folder> [vault-root]");
  process.exit(2);
}

const schemaResult = loadSchemaText(await readFile(schemaPath, "utf8"), schemaPath);
const sources = [];
for (const entry of await readdir(rulesFolder, { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith(".rules.md") && !/readme/i.test(entry.name)) {
    const sourcePath = path.join(rulesFolder, entry.name);
    sources.push({ path: sourcePath, content: await readFile(sourcePath, "utf8") });
  }
}
const rulesResult = loadRuleTexts(sources);
const vaultRoot = explicitVaultRoot ? path.resolve(explicitVaultRoot) : path.resolve(path.dirname(schemaPath), "..", "..");
const folderCache = new Map();
for (const profile of rulesResult.profiles) for (const rule of profile.rules ?? []) {
  const folder = rule.target?.folder;
  if (!folder || folderCache.has(folder)) continue;
  try { folderCache.set(folder, (await stat(path.join(vaultRoot, folder))).isDirectory()); } catch { folderCache.set(folder, false); }
}
const diagnostics = [...schemaResult.diagnostics, ...rulesResult.diagnostics];
if (schemaResult.schema) diagnostics.push(...validateCoherence(schemaResult.schema, rulesResult.profiles, { folderExists: (folder) => folderCache.get(folder) ?? false }));

console.log(`Schéma : ${schemaResult.schema ? "chargé" : "invalide"}`);
console.log(`Profils : ${rulesResult.profiles.length}`);
console.log(`Diagnostics : ${diagnostics.length}`);
for (const item of diagnostics) console.log(`[${item.severity}] ${item.filePath ?? ""} ${item.rule ?? ""} ${item.message}`.trim());
if (diagnostics.some((item) => item.severity === "error")) process.exitCode = 1;
