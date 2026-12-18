# Recherche sémantique locale de photographies : choix de SigLIP2 et optimisation sur CPU

**Stéphan Gabrielli — expérimentation STE-PHOTO-IA.** Synthèse publique candidate des rapports G1, G2, d'optimisation CPU et de garde-fous du 23 au 28 octobre 2026. Résultats documentés par le projet original sur une machine et un corpus donnés, **non reproduits dans cette publication**. Assistance IA pendant le développement. Les résultats d'indexation ne constituent pas une mesure sur toute une photothèque.

## Objectif et critères

Permettre à un photographe de rechercher des images par description ou par similarité avec une image, indépendamment d'un catalogue propriétaire, sans envoyer les photographies à un service distant. Privilégier la pertinence, la portabilité, le fonctionnement local sur CPU et la préservation des sources. Séparer moteur, décodeur, index, recherche et évaluation pour que les outils restent remplaçables.

## Comparer les moteurs et la fusion

G1 compare SigLIP2 et Sentence CLIP sur 178 copies autorisées (175 RAW et 3 JPEG), annotées par leur propriétaire, et 24 requêtes en français et anglais. Une partie des requêtes sert à calibrer, une autre à évaluer, incluant des contrôles négatifs. Les scores cosinus ne sont pas mélangés entre les deux espaces vectoriels. Trois fusions par reciprocal rank fusion (RRF, constante 60) sont également évaluées.

| Classement | Précision @5 macro | Précision @10 macro | Rappel @10 macro |
|---|---:|---:|---:|
| SigLIP2 | 0,733 | 0,608 | 0,613 |
| Sentence CLIP | 0,467 | 0,325 | 0,405 |
| RRF 50/50 | 0,633 | 0,475 | 0,495 |
| RRF 70/30 | 0,667 | 0,525 | 0,523 |
| RRF 80/20 | 0,667 | 0,542 | 0,532 |

Dans ce test, le score de rappel @10 de SigLIP2 dépasse de 0,208 celui de Sentence CLIP. Les trois fusions dégradent le classement par rapport à SigLIP2 seul. La complémentarité existe, mais l'union oracle des top-10 n'aurait ajouté en moyenne que 0,025 au rappel @10 ; le deuxième encodeur augmente en outre les coûts mémoire et calcul.

Le choix G1 est donc de retenir **SigLIP2 seul**, et de conserver Sentence CLIP comme référence d'évaluation. Le seuil cosinus proposé (0,088735) a été ajusté après l'évaluation finale pour rejeter les quatre contrôles négatifs ; ce résultat n'est donc pas une validation indépendante de ce seuil. Deux labels restent en attente de confirmation humaine. Leur analyse de sensibilité ne change pas la décision selon le rapport d'origine.

## Architecture retenue

```mermaid
flowchart LR
  A[Inventaire de copies RAW/JPEG] --> B[SHA-256 et décodage]
  B --> C[Aperçu embarqué ou JPEG]
  C --> D[Prétraitement validé]
  D --> E[SigLIP2 CPU]
  E --> F[Index SQLite WAL]
  Q[Texte ou image] --> G[Encodage de requête]
  G --> H[Similarité, seuil et top-k]
  F --> H
  H --> I[Résultats et diagnostics]
```

Le modèle documenté est google/siglip2-base-patch16-224, révision 75de2d55ec2d0b4efc50b3e9ad70dba96a7b2fa2. Les embeddings sont normalisés ; seuil et top-k sont distincts et les tris stables. L'index associe les signatures du modèle et du prétraitement. Des stratégies incrémentales empêchent le recalcul si le fichier est inchangé ; une découverte incomplète ne doit jamais provoquer une réconciliation de suppressions massive. Un seuil adéquat dépend du corpus et du modèle.

G2 documente 178/178 indexations sans échec, 0 recalcul lors d'une seconde passe et 178/178 empreintes de fichiers sources inchangées avant/après les essais. L'intégrité SQLite et la reprise ont été contrôlées. La suite G2 rapportait 22 tests réussis.

## Optimiser sans changer la pertinence

Sur un CPU Intel Core i5-4440 (4 cœurs), les expérimentations ont comparé le prétraitement, la taille des lots, la parallélisation, PyTorch CPU et OpenVINO.

1. Lire les aperçus JPEG intégrés aux RAW quand c'est possible ; conserver le décodage de secours lorsque nécessaire.
2. Redimensionner avant les grandes copies mémoire, sans modifier les tenseurs d'entrée dans le chemin validé.
3. Exécuter un pipeline à soumission et prélecture bornées ; optimiser le chemin critique au lieu d'additionner les durées chevauchantes de chaque étape.
4. Garder la persistance SQLite et le contrôle de reprise.

| Configuration sur 178 photos | Durée | Débit |
|---|---:|---:|
| Référence lot 6 / 1 préparateur | 238,331 s | 0,7469 img/s |
| Prétraitement anticipé, lot 12 / 1 préparateur | 203,335 s | 0,8754 img/s |
| Prétraitement anticipé, lot 12 / 2 préparateurs | 129,184 s | 1,3779 img/s |

Le rapport observe +84,5 % de débit et 45,8 % de temps en moins par rapport au témoin contemporain. Une seconde expérience courte en alternance, sur 36 images réutilisées, donne 1,5623 contre 2,7956 img/s pour la référence et le candidat (72 traitements par variante). Elle confirme la piste sur petite série chaude et ne permet pas de prédire une photothèque entière sur disque froid.

Les deux candidats ont conservé les tenseurs d'entrée (178/178 empreintes identiques), les 24 top-10 textuels ainsi que les mesures de pertinence. Les 178 empreintes de sources sont restées inchangées.

### Pourquoi ne pas retenir OpenVINO ?

Un essai sur 12 images a comparé l'inférence PyTorch et la conversion directe de l'encodeur visuel vers OpenVINO FP32. Les vecteurs sont quasi identiques (cosinus minimal 0,99999988 rapporté), mais les temps varient avec la charge. À lot 6 / 4 threads les meilleurs débits sont presque égaux (2,612 contre 2,624 img/s) ; à lot 12, PyTorch est meilleur dans le meilleur passage (4,396 contre 3,510 img/s). Aucun bénéfice convaincant n'est mis en évidence sur cette machine. OpenVINO demeure une piste de benchmark, non un composant du pipeline retenu. La comparaison complète G1 n'a pas été refaite pour cette piste écartée.

## Garde-fous et limites

- Le projet vise la lecture seule des sources ; un scan à blanc doit être séparé du traitement. Une racine indisponible, une erreur locale ou une interruption ne doit pas faire disparaître les actifs.
- Les garde-fous documentés incluent exclusions explicites, refus des jonctions/liens, sources/destinations distinctes et contrôle des écritures applicatives. Ils ne constituent pas une sandbox de système d'exploitation contre du code natif hostile.
- Le corpus est unique ; échantillons de certaines classes rares, labels à revoir, seuil ajusté après mesure. Une seconde évaluation indépendante est indispensable.
- Les performances varient avec processeur, disque, charge, type RAW et démarrage du modèle. La recherche d'une accélération n'autorise pas de dégrader la pertinence.
- Les fichiers photographiques, chemins, annotations individuelles, empreintes et classements image par image ne sont pas publiés. Préparer un corpus public/licencié ou synthétique et un protocole reproductible avant de publier des données.

## Contribution à rendre réutilisable

Le code candidat à extraire est le contrat de sources et de backends, le moteur d'indexation incrémentale, les tests de garde-fous, l'outil d'évaluation et les scripts de benchmark. Leur publication nécessite la revue des sources actuelles et des licences tierces. Le résultat essentiel de cette recherche : sur la configuration évaluée, un modèle unique et un pipeline optimisé offrent un meilleur compromis que l'accumulation de modèles ou une dépendance d'accélération supplémentaire.
