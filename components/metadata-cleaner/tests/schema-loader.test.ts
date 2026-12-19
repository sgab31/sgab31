import test from "node:test";
import assert from "node:assert/strict";
import { loadSchemaText } from "@sgab31/sga-ontology-core";

const valid = `
required: [création, type]
optional: [statut, tags]
order: [création, type, statut, tags]
types:
  création: datetime
  type: string
  statut: string
  tags: list
formats: { création: DD/MM/YY HH:mm }
renames: { subtype: statut }
enums: { type: [projet], statut: [en_cours] }
defaults: {}
lists: [tags]
`;

test("charge un Schema.yaml valide", () => {
  const result = loadSchemaText(valid);
  assert.equal(result.diagnostics.length, 0);
  assert.deepEqual(result.schema?.enums.type, ["projet"]);
});

test("signale les invariants structurels du schéma", () => {
  const result = loadSchemaText(valid.replace("type: string", "").replace("lists: [tags]", "lists: [statut]"));
  assert.ok(result.diagnostics.some((item) => item.code === "schema.required-without-type"));
  assert.ok(result.diagnostics.some((item) => item.code === "schema.list-type-mismatch"));
});

test("retourne une erreur explicite pour un YAML invalide", () => {
  const result = loadSchemaText("required: [");
  assert.equal(result.schema, undefined);
  assert.equal(result.diagnostics[0]?.code, "schema.invalid-yaml");
});
