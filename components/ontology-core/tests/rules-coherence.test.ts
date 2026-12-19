/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import test from "node:test";
import assert from "node:assert/strict";
import { loadRuleTexts, loadSchemaText, validateCoherence } from "../src";

const schema = loadSchemaText(`
required: [type]
optional: [statut, tags]
order: [type, statut, tags]
types: { type: string, statut: string, tags: list }
formats: {}
renames: {}
enums: { type: [projet], statut: [actif] }
defaults: {}
lists: [tags]
`).schema!;

test("charge uniquement les fichiers .rules.md et ignore README", () => {
  const result = loadRuleTexts([
    { path: "rules/Projects.rules.md", content: "rules: []" },
    { path: "rules/README.rules.md", content: "invalid: [" },
    { path: "rules/notes.md", content: "rules: []" }
  ]);
  assert.equal(result.profiles.length, 1);
  assert.equal(result.profiles[0]?.profileName, "Projects");
});

test("détecte propriétés, enums, modes, dossiers, profils et listes incohérents", () => {
  const profiles = loadRuleTexts([{ path: "rules/Bad.rules.md", content: `
include: [Missing]
rules:
  - name: Mauvaise règle
    target: { folder: MissingFolder }
    set:
      inconnu: { mode: magic, value: x }
      type: { mode: replace, value: documentation }
      tags: { mode: replace, value: tag }
` }]).profiles;
  const diagnostics = validateCoherence(schema, profiles, { folderExists: () => false });
  for (const code of ["rules.missing-profile", "rules.missing-folder", "rules.unknown-property", "rules.unknown-mode", "rules.invalid-enum", "rules.list-assigned-scalar"]) {
    assert.ok(diagnostics.some((item) => item.code === code), code);
  }
});

test("détecte deux remplacements contradictoires sur le même dossier", () => {
  const profiles = loadRuleTexts([{ path: "rules/Conflict.rules.md", content: `
rules:
  - { name: A, target: { folder: Projects }, set: { type: { mode: replace, value: projet } } }
  - { name: B, target: { folder: Projects }, set: { type: { mode: replace, value: autre } } }
` }]).profiles;
  assert.ok(validateCoherence(schema, profiles).some((item) => item.code === "rules.contradiction"));
});
