# SGA Vault Radar — 0.1.2 (candidate)

Plugin Obsidian de diagnostic d'attention. Il analyse localement des notes Markdown et met en avant tâches ouvertes/en retard, échéances, projets, notes dormantes, liens non résolus, champs YAML manquants et mots-clés. Le score est une heuristique de priorisation, pas une mesure de qualité ni une recommandation IA.

## Installation d'essai

Node 18+ pour construire et tester ; aucune dépendance npm externe. Obsidian 1.5.0 minimum déclaré (non vérifié sur toutes les versions). Exécuter `npm test`, puis copier les trois fichiers de `dist/` dans `.obsidian/plugins/sga-vault-radar/` d'un **coffre de test**, pas dans le coffre de travail. Désactiver/réactiver le plugin. Les réglages existants sont conservés par la normalisation.

Configurer les dossiers inclus/exclus et la destination du rapport : les valeurs par défaut reflètent la taxonomie SGA, pas une arborescence Obsidian universelle. Une liste d'inclusion vide analyse tout le coffre sous réserve des exclusions et du plafond. Les dossiers absents sont visibles dans le résumé HealthSummary.

## Architecture

`main.js` : configuration persistée, lecture Markdown via Obsidian, analyse des signaux, tri de scores, vue et rapport Markdown, contrat HealthSummary v1 sans scan implicite. `styles.css` : vues et réglages. `manifest.json` : intégration. Le rapport est un document généré à la demande : il peut être remplacé s'il possède les deux marqueurs Radar ; ne pas le modifier manuellement. Un rapport ne doit pas servir de sauvegarde. La vérification avant écriture n'est pas atomique en cas d'accès concurrent ; tester sur un coffre dédié.

Aucune requête réseau n'est présente dans la source examinée. Les rapports peuvent contenir des chemins et titres de notes locales ; ne pas les partager sans relire. Le format YAML du rapport est propre au plugin, pas certifié conforme à votre schéma de métadonnées. L'interface et l'export réel sur Obsidian desktop/mobile ne sont pas encore validés.

## Tests et provenance

Base : branche Agent, version 0.1.1 ; onze tests Node 24.24.0 réussis (six contrats existants, cinq nouveaux tests de sûreté). Obsidian est simulé. La version 0.1.2 est une candidate et non une release stable. Correctifs : refus des destinations Markdown invalides et fichiers préexistants sans marqueurs de rapport. Le projet historique n'est pas modifié.

Licence MPL-2.0 pour le code original, à confirmer en cas de contributions tierces. Développement assisté par IA, Stéphan Gabrielli / ChatGPT. Voir LICENSE et docs/HOME_INTEGRATION.md.
