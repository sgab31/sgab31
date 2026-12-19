import { cp, mkdir, readFile, stat } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
if (manifest.version !== packageJson.version) {
  throw new Error(`Version mismatch: manifest ${manifest.version}, package ${packageJson.version}`);
}

const mainPath = path.join(root, "main.js");
execFileSync(process.execPath, ["--check", mainPath], { stdio: "inherit" });
if ((await stat(mainPath)).size === 0) throw new Error("main.js is empty");

const dist = path.join(root, "dist");
await mkdir(dist, { recursive: true });
for (const name of ["main.js", "manifest.json", "styles.css"]) {
  await cp(path.join(root, name), path.join(dist, name));
}
console.log(`Built ${manifest.id} ${manifest.version} in ${dist}`);
