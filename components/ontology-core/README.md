# @sgab31/sga-ontology-core

Cœur ontologique TypeScript déterministe partagé par les outils SGA.

Il reste indépendant d’Obsidian, de toute interface utilisateur et de tout fournisseur d’intelligence artificielle. `Schema.yaml` et les profils `*.rules.md` fournis par l’application consommatrice restent les seules sources de vérité.

## Fonctionnalités

- chargement et validation structurelle de `Schema.yaml` ;
- chargement des profils `*.rules.md` ;
- diagnostics croisés entre schéma et règles ;
- correspondance déterministe des règles selon les chemins ;
- normalisation des noms de propriétés, listes, dates, enums et ordre ;
- modes `replace`, `set-if-empty`, `ensure-list`, `from-filename` et `from-path-segment` ;
- préservation des propriétés inconnues et des wikiliens YAML ;
- sérialisation du frontmatter avec conservation des commentaires lorsque possible.

## Statut et installation

Version candidate 1.0.1, MPL-2.0. Cette copie est une proposition de publication, pas un paquet npm publié ni un tag stable. L'ancien dépôt 1.0.0 reste privé ; ne pas utiliser l'ancienne URL GitHub comme preuve d'installation publique.

Dans le dossier de la bibliothèque, installer et contrôler les dépendances, puis exécuter `npm run validate`. Le moteur ne lit ni n'écrit les fichiers du coffre lui-même ; l'appelant doit contrôler la prévisualisation, l'application des changements et les sauvegardes.

## Utilisation

```ts
import {
  loadRuleTexts,
  loadSchemaText,
  normalizeMetadata,
  validateCoherence
} from "@sgab31/sga-ontology-core";

const schema = loadSchemaText(schemaYaml);
const rules = loadRuleTexts(ruleSources);

if (schema.schema) {
  const diagnostics = validateCoherence(schema.schema, rules.profiles);
  const result = normalizeMetadata(
    metadata,
    schema.schema,
    rules.profiles,
    fileDescriptor
  );
}
```

## Développement

```bash
npm install --ignore-scripts
npm run validate
```

La commande exécute le typage strict, les tests et la construction de `dist/`.


## État de vérification — 19 décembre 2026

- 8 tests isolés réussis sous Node 24, sans accès au YAML ni au système de fichiers du coffre : `npm run test:isolated`.
- Les 13 tests d'origine, le typecheck et le build complet restent à exécuter avec les dépendances. Le lockfile original n'était pas inclus dans la collecte filtrée ; il faut contrôler le nouveau lockfile ou comparer au lockfile canonique.
- Deux corrections ciblées : `set-if-empty` sur une valeur existante ne déclenche plus de faux diagnostic de mode inconnu ; un profil désactivé passé directement au normaliseur n'est plus appliqué.
- Limites : formats date/datetime prédéfinis, pas tous les formats arbitraires ; `include` est diagnostiqué, pas un mécanisme complet de résolution de profils. Les diagnostics ne remplacent pas une validation complète ; ne pas exécuter des schémas non fiables. Les propriétés à noms réservés, collisions entre valeurs d'audit, structures YAML complexes, dates invalides et idempotence globale nécessitent des tests supplémentaires. Les règles peuvent modifier les données ; conserver une sauvegarde et prévisualiser.

Dépendance d'exécution : YAML (ISC, https://github.com/eemeli/yaml). Outils de développement : TypeScript (Apache-2.0, https://github.com/microsoft/TypeScript), esbuild (MIT, https://github.com/evanw/esbuild), types Node (vérifier licence et versions installées). Ces indications concernent les dépôts amont, pas une vérification d'un arbre de dépendances installé. Ne pas redistribuer de binaires sans les notices applicables.

Code d'origine SGA, développement assisté par IA. Licence MPL-2.0, voir LICENSE. Les données, schémas réels du coffre et règles privées ne font pas partie de cette distribution.
