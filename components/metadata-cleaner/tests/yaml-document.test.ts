import test from "node:test";
import assert from "node:assert/strict";
import { renderMarkdownWithFrontmatter, serializeFrontmatterPreservingComments } from "@sgab31/sga-ontology-core";

test("préserve les commentaires YAML et ne modifie jamais le corps Markdown", () => {
  const body = "# Titre\n\nCorps avec [[Lien]] et une tâche - [ ] intacte.\n";
  const frontmatter = "# commentaire principal\ntype: connaissance # commentaire de type\ntags:\n  - obsidian\n";
  const serialized = serializeFrontmatterPreservingComments({ type: "projet", tags: ["obsidian", "plugin"] }, frontmatter);
  assert.ok(serialized?.includes("# commentaire principal"));
  assert.ok(serialized?.includes("# commentaire de type"));
  const markdown = renderMarkdownWithFrontmatter(serialized!, body);
  assert.equal(markdown.split("---\n").at(-1), body);
});
