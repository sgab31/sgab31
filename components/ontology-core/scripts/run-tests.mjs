import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { readdir, rm } from "node:fs/promises";
import path from "node:path";

const output = path.resolve(".test-dist");

async function findTests(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const target = path.join(folder, entry.name);
    return entry.isDirectory() ? findTests(target) : entry.name.endsWith(".test.ts") ? [target] : [];
  }));
  return nested.flat();
}

try {
  const entryPoints = await findTests(path.resolve("tests"));
  await build({
    entryPoints,
    outdir: output,
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node20",
    sourcemap: "inline",
    outExtension: { ".js": ".cjs" }
  });
  // Les sorties esbuild portent déjà l'extension .js ; cette seconde recherche évite les globs dépendants du shell.
  const outputFiles = await findJavaScriptTests(output);
  const result = spawnSync(process.execPath, ["--test", ...outputFiles], { stdio: "inherit" });
  process.exitCode = result.status ?? 1;
} finally {
  await rm(output, { recursive: true, force: true });
}

async function findJavaScriptTests(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const target = path.join(folder, entry.name);
    return entry.isDirectory() ? findJavaScriptTests(target) : entry.name.endsWith(".test.cjs") ? [target] : [];
  }));
  return nested.flat();
}
