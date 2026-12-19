/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import test from "node:test";
import assert from "node:assert/strict";
import { loadRuleTexts, loadSchemaText, normalizeMetadata } from "../src";

const schema = loadSchemaText(`
required: [création, type]
optional: [titre, sous_type, domaine, statut, tags, related, custom]
order: [création, titre, type, sous_type, domaine, statut, tags, related, custom]
types: { création: datetime, titre: string, type: string, sous_type: string, domaine: string, statut: string, tags: list, related: list, custom: string }
formats: { création: DD/MM/YY HH:mm }
renames: { subtype: sous_type }
enums: { type: [projet, connaissance], statut: [en_cours, actif] }
defaults: {}
lists: [tags, related]
`).schema!;

const profiles = loadRuleTexts([{ path: "rules/Projects.rules.md", content: `
rules:
  - name: Projets
    target: { folder: 08_Projects, recursive: true }
    set:
      type: { mode: replace, value: projet }
      titre: { mode: from-filename }
      statut: { mode: set-if-empty, value: actif }
      tags: { mode: ensure-list, value: projet }
      domaine: { mode: from-path-segment, base: 08_Projects, index: 0, transform: slug-lower }
` }]).profiles;

test("renomme, normalise enums/listes/dates, applique les cinq modes et ordonne", () => {
  const result = normalizeMetadata({ custom: "gardé", subtype: "plugin", statut: "En cours", tags: "obsidian", related: ["[[A]]", "[[A]]"], création: "2026-07-27T08:30:00" }, schema, profiles,
    { path: "08_Projects/Développements/Metadata Cleaner.md", basename: "Metadata Cleaner" });
  assert.equal(result.metadata.type, "projet");
  assert.equal(result.metadata.sous_type, "plugin");
  assert.equal(result.metadata.statut, "en_cours", "set-if-empty ne doit pas écraser une valeur intentionnelle");
  assert.deepEqual(result.metadata.tags, ["obsidian", "projet"]);
  assert.deepEqual(result.metadata.related, ["[[A]]"]);
  assert.equal(result.metadata.domaine, "developpements");
  assert.equal(result.metadata.titre, "Metadata Cleaner");
  assert.equal(result.metadata.création, "27/07/26 08:30");
  assert.equal(result.metadata.custom, "gardé");
  assert.deepEqual(Object.keys(result.metadata).slice(0, 4), ["création", "titre", "type", "sous_type"]);
});

test("conserve une propriété inconnue par défaut", () => {
  const result = normalizeMetadata({ type: "projet", legacy: "important" }, schema, [], { path: "x.md", basename: "x" }, { addRequired: false });
  assert.equal(result.metadata.legacy, "important");
  assert.ok(!result.changes.some((change) => change.property === "legacy"));
});

test("déplace une propriété inconnue vers l'audit sans perdre sa valeur", () => {
  const result = normalizeMetadata({ type: "projet", legacy: "important" }, schema, [], { path: "x.md", basename: "x" }, { addRequired: false, unknownPolicy: "move-to-audit" });
  assert.equal(result.metadata.legacy, undefined);
  assert.deepEqual(result.metadata.metadata_cleaner_audit, { unknown: { legacy: "important" } });
  assert.ok(result.changes.some((change) => change.fromProperty === "legacy" && change.property === "metadata_cleaner_audit"));
});

test("signale une enum invalide sans l'inventer", () => {
  const result = normalizeMetadata({ type: "documentation" }, schema, [], { path: "x.md", basename: "x" }, { addRequired: false });
  assert.equal(result.metadata.type, "documentation");
  assert.ok(result.diagnostics.some((item) => item.code === "metadata.invalid-enum"));
});

test("préserve les wikiliens analysés comme tableaux YAML imbriqués", () => {
  const result = normalizeMetadata({ type: "projet", related: [["Projet parent"]] }, schema, [], { path: "x.md", basename: "x" }, { addRequired: false });
  assert.deepEqual(result.metadata.related, ["[[Projet parent]]"]);
});

test("n'applique aucune valeur lorsqu'un même fichier reçoit deux remplacements contradictoires", () => {
  const contradictory = loadRuleTexts([{ path: "rules/Conflict.rules.md", content: `
rules:
  - { name: A, target: { folder: 08_Projects }, set: { type: { mode: replace, value: projet } } }
  - { name: B, target: { folder: 08_Projects }, set: { type: { mode: replace, value: connaissance } } }
` }]).profiles;
  const result = normalizeMetadata({}, schema, contradictory, { path: "08_Projects/Test.md", basename: "Test" }, { addRequired: false });
  assert.equal(result.metadata.type, undefined);
  assert.ok(result.diagnostics.some((item) => item.code === "rules.runtime-contradiction"));
});
