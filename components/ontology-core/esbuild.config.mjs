import { build } from "esbuild";

await build({
  entryPoints: ["src/index.ts"],
  bundle: true,
  platform: "neutral",
  format: "esm",
  target: "es2022",
  sourcemap: true,
  treeShaking: true,
  outfile: "dist/index.js",
  external: ["yaml"]
});
