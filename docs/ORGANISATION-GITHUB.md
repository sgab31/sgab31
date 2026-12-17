# Organisation GitHub — SGA

Mise à jour : 17 décembre 2026.

## Principe

Un compte GitHub, des dépôts autonomes au même niveau ; aucun dossier parent GitHub ne contient les autres dépôts. Le README du dépôt de profil est le portail thématique. Les dépôts privés restent les sources de développement ; les vitrines publiques sont des publications sélectionnées, non des miroirs automatiques.

```mermaid
flowchart TD
  A[Compte sgab31] --> P[Dépôts privés de développement]
  A --> V[Dépôts publics]
  P --> G[Sélection et audit]
  G --> H[Validation humaine]
  H --> V
  V --> R[Profil bilingue sgab31/sgab31]
  V --> T[Vitrines et recherche]
```

## Arborescence publique

```text
sgab31/
├── sgab31/                      profil et portail bilingue
├── hors-circuit-showcase/       coopérer et agir
├── metaxy-showcase/             explorer et imaginer
├── knowledge-learning-showcase/ comprendre et apprendre
├── obsicomp-showcase/           capture locale
├── numerique-autonome-showcase/ diagnostic
├── digital-sovereignty/         recherche et pédagogie
├── open-interoperability/       recherche et contrats
└── carnets-showcase/            cible ; création à confirmer
```

État observé : huit dépôts publics, dont le profil. Carnets dispose déjà d'une [page de présentation](../projects/carnets.md).

## Organisation fonctionnelle

- Metaxy : explorer et imaginer.
- Hors-Circuit : coopérer et agir.
- Knowledge & Learning : comprendre et apprendre (Knowledge Service, Curator, Expertise, MCPMN).
- ObsiComp, NumeriqueAutonome et Carnets : choisir et maîtriser.
- Digital Sovereignty : recherche et principes transversaux.
- Open Interoperability : recherche sur les échanges, contrats et composants réutilisables.

Ces relations décrivent une vision, pas des intégrations techniques attestées.

## Structure recommandée d'une vitrine

```text
README.md           anglais, entrée principale
README.fr.md        français (ou section bilingue)
ARCHITECTURE.md     architecture réelle et cible distinctes
STATUS.md           état et limites
ROADMAP.md          perspectives
DEMONSTRATION.md    parcours et preuves
research/           études et notes de conception en français
docs/               documentation complémentaire
screenshots/        captures autorisées
demo/               démonstrations
src/                code sélectionné et audité, si publiable
tests/              tests reproductibles, si disponibles
LICENSE             conditions de réutilisation à décider
CONTRIBUTING.md     modalités de contribution, si pertinentes
```

Structure cible, non inventaire des fichiers déjà présents. Les documents de recherche restent dans leur dépôt thématique de référence et sont reliés depuis les autres projets plutôt que dupliqués.

## Processus de publication

1. Identifier les documents, composants ou démonstrations utiles.
2. Vérifier la provenance, les droits, les licences, les secrets, les données personnelles et les dépendances.
3. Séparer état attesté, résultats rapportés, hypothèses et objectifs.
4. Préparer les versions publiques sans modifier les originaux privés.
5. Faire valider les éléments à risque ; publier uniquement les éléments autorisés.
6. Relier au portail, dater et versionner les mises à jour.

Les audits heuristiques ne certifient pas l'absence de secrets. Ne jamais rendre public un dépôt privé complet simplement pour créer une vitrine. Ne pas publier les rapports d'audit privés.

## Navigation et gouvernance

Le profil bilingue constitue le point d'entrée. Topics recommandés : `sga`, `digital-autonomy`, `knowledge-learning`, `interoperability`, `local-first`, `showcase`. Épinglage et topics : à configurer séparément ; pas de déplacement des dépôts prévu.

Pour les recherches : documents en français avec titre, date, provenance, statut, limites, sources et, si nécessaire, résumé anglais. Pour le code : licence explicite après arbitrage, procédure de reproduction et tests réellement exécutés. La visibilité publique ne vaut pas licence open source.
