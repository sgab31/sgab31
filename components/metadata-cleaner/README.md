# SGA Metadata Cleaner 2.0.1 — candidate MPL-2.0

Plugin Obsidian de contrôle et normalisation des métadonnées YAML. Prévisualisation, sélection des corrections, sauvegarde et restauration sont proposées dans l'interface.

## Construction

Node 24 recommandé. Construire et empaqueter SGA Ontology Core 1.0.1, puis placer `sgab31-sga-ontology-core-1.0.1.tgz` dans le dossier parent. La dépendance est déclarée en chemin relatif dans package.json. Le moteur est requis avant npm ci. Voir la contribution Ontology Core du profil GitHub.

```powershell
npm ci --ignore-scripts
npm run validate
```

Le build produit main.js. Pour un essai, copier main.js, manifest.json et styles.css dans .obsidian/plugins/sga-metadata-cleaner d'un coffre fictif. Configurer un schéma et des règles synthétiques. Le plugin peut écrire et restaurer des notes. Sauvegarder le coffre avant tout usage réel.

## Validation

Recette Windows rapportée par l'auteur : typage et build réussis, 13 tests automatisés réussis. Ces tests portent surtout sur le moteur partagé. Prévisualisation et correction d'une note confirmées manuellement dans un coffre fictif. Restauration et cas d'erreur restent à vérifier avant diffusion stable.

Le lockfile fourni correspond à la recette locale. Le chemin du tarball doit être conservé pour npm ci. Les règles et données du coffre personnel sont exclues. La candidate n'est pas encore une release stable.
