# Dialogue local et état conversationnel contrôlé : expérimentation L1

**Auteur : Stéphan Gabrielli — SGA Conversation Lab.** État expérimental au 18 décembre 2026. Version du protocole 0.4 / L1, commit source 45837ab17a33d4f200f687443730046f51041770. Assistance IA pendant le développement et la rédaction ; résultats provenant d'exécutions reproductibles.

## Motivation

Les assistants conversationnels ont souvent besoin de poser des questions avant de proposer une réponse, une recommandation ou une action. Or un utilisateur peut changer d'avis, corriger une préférence, refuser une question, revenir à un sujet antérieur ou arrêter l'entretien. Le contexte textuel seul ne distingue pas toujours une proposition générée d'une question effectivement reçue, ni l'information ancienne de sa version corrigée.

L'objectif du laboratoire est d'étudier des mécanismes explicites de contrôle, en laissant à l'utilisateur la maîtrise de ses faits, choix et limites. Il ne s'agit pas de prétendre améliorer la capacité linguistique d'un modèle par une règle universelle, mais d'isoler des sous-problèmes et de mesurer les conséquences des choix de conception.

## Trois questions initiales

### R01 — Référents et ambiguïté

La réponse « les deux » ne signifie pas la même chose selon qu'une question contenant deux possibilités est encore active ou que ces options viennent simplement d'être évoquées. Le pilote oppose rattachement à une question ouverte et demande de clarification. Une négation explicite doit subsister. À terme mesurer les rattachements faux et les demandes de clarification injustifiées, y compris au tour suivant.

### R02 — Correction, clôture et faits obsolètes

Une personne peut corriger une réponse et fermer une question simultanément. Dans le premier pilote, « Non pour la mer, on clôt cette question » représenté seulement comme une correction faisait perdre la clôture. Un événement « les deux » suivant réactivait mer et montagne. La variante corrige le contrat d'événements et ajoute une clôture locale ; elle distingue la correction sur le thème actuel de celle d'un fait distinct, par exemple un budget. Le prototype historique est conservé. Cette expérience montre qu'un défaut de représentation peut précéder toute décision du contrôleur ; elle ne montre pas qu'un LLM reconnaît spontanément les deux actes.

### R03 — Stratégie et contrôle humain

Le choix d'une relance utile ne doit pas se réduire à maximiser la collecte d'informations. R03 modélise arrêt, réponse directe, clarification, sujets refusés et questions facultatives. La politique de départ sélectionne la première option disponible, donc son ordre encode un choix arbitraire. Il faudra comparer à un critère d'utilité (la réponse changerait-elle le résultat ?) et vérifier la stabilité quand l'ordre des candidats est inversé.

## Architecture L1 : journal à deux phases

Le laboratoire isole texte et annotations, contrôleur déterministe et programme de comparaison. Il n'exécute aucun appel distant. Les annotations sont fournies ; les attentes du juge sont réservées au programme de comparaison, pas transmises au contrôleur.

```mermaid
flowchart LR
  A[Texte visible et actes annotés] --> B[Validation des actes]
  B --> C[Contrôleur et état]
  C --> D[SQLite generated]
  D --> E{Livraison réussie ?}
  E -->|Oui| F[SQLite delivered]
  E -->|Interruption simulée| G[Rejouer le même tour]
  G --> D
  F --> H[Projection de l'état visible]
  H --> I[Comparaison aux attentes]
```

Le journal distingue une ligne generated (réservation d'une révision, résultat préparé) et une ligne delivered (livraison enregistrée). Une projection utilise uniquement les tours livrés. Une demande identique pour la même session et le même identifiant de tour réutilise le résultat ; un contenu différent à cet identifiant est refusé. Les identifiants d'actes sont validés et propres à la session. Les corrections doivent cibler un fait actif, et conservent sa filiation. Les événements peuvent aussi fermer une question, refuser un thème, le rouvrir, changer le but ou arrêter définitivement la session.

## Vérification reproduite

Les commandes suivantes ont été exécutées dans une copie locale du bundle 0.4, à la révision indiquée, avec Python 3.12.16 sous Linux, sans modèle ni paquet tiers :

```bash
python -m unittest discover -s legacy/prototype
python -m unittest -v test_pilot test_l1
python pilot.py
python -m conversation_lab replay --suite dev
```

| Vérification | Résultat |
|---|---:|
| Tests du prototype historique | 8/8 |
| Tests du pilote et L1 | 17/17 (3 pilote + 14 L1) |
| Scénarios de développement R01–R03 | 10/10 |
| Dialogues de développement S | 10/10 |
| Appels à un modèle externe | 0 |

Il ne s'agit pas de 45 validations indépendantes : les jeux R et S et les tests partagent une partie de la logique et des cas de développement. Ils sont écrits manuellement et connus du développeur.

Un cas S08 vérifie l'interruption locale avant livraison : après génération et interruption simulée, aucune nouvelle question n'est visible dans la projection active. À la répétition de la demande, le résultat est réutilisé et marqué livré une seule fois dans le journal. Ce résultat porte sur l'enregistrement local, pas sur une garantie de livraison réseau exactement une fois.

Les tests couvrent notamment ambiguïté, correction, arrêt, choix référentiel, fermeture locale, refus, isolation de sessions, collision d'identifiants, entrées invalides, confidentialité du juge, reprise. Le bilan d'origine rapporte une contre-épreuve en modifiant une attente de S01 ; le test de l'échec CLI a aussi été rejoué au sein de la suite.

## Limites et confidentialité

- Les actes sont annotés à l'avance : la compréhension du français libre, la qualité des relances et le naturel ne sont pas démontrés.
- Le stockage de recherche contient des traces en clair ; utiliser exclusivement des cas synthétiques. Avant tout usage réel, étudier rétention, chiffrement, effacement et consentement.
- L'interruption intervient avant une livraison locale, sans fournisseur réseau, streaming ni accusé de réception client.
- Une politique simple, des exemples limités et un corpus de développement ne constituent pas une preuve de généralisation.
- La compatibilité Windows, les performances avec un LLM, le coût et la latence ne sont pas encore mesurés.

## L2 : protocole proposé

1. Préparer des dialogues inédits par paires : correction seule ou correction avec clôture ; refus temporaire ; changement de but ; réponse différée ; reprise ; contexte non fiable.
2. Figer les cas, séparer développement et test ; conserver attentes et annotations hors de la portée des deux variantes.
3. Comparer à modèle/paramètres/cadre identiques A (historique seul) et B (état extrait du texte). Tester plusieurs exécutions lorsque la génération est stochastique.
4. Mesurer par dialogue référents perdus, faits réactivés, relances indues, refus non respectés, taux de tâche achevée, coûts et latences. Noter la fluidité en aveugle, dans un ordre aléatoire.
5. Conserver essais négatifs et erreurs, distinguer erreur de reconnaissance d'acte et erreur de politique. Si B accroît les clarifications à erreur égale, revoir la représentation.
6. Tester en parallèle l'isolation des sessions, l'idempotence de bout en bout avec accusé de réception, et l'effacement.

L2 n'a pas encore été exécuté.

## Repères scientifiques exploratoires

Repères documentés dans R01–R03 ; les résumés ont été consultés le 17 décembre 2026, pas une revue exhaustive ni une reproduction de ces travaux.

- Miehling et al., Findings EMNLP 2024 : https://aclanthology.org/2024.findings-emnlp.843/
- Guan et al., revue v3 : https://arxiv.org/abs/2503.22458v3
- Bae et al., suppression sélective de souvenirs : https://arxiv.org/abs/2210.08750
- LongMemEval : https://arxiv.org/abs/2410.10813
- PlanLLM, EACL 2024 : https://aclanthology.org/2024.eacl-long.77/
- Dialogue Action Tokens : https://arxiv.org/abs/2406.11978

## Inscription dans les communs numériques

Le journal local, les contrats d'événements et le protocole de tests sont indépendants d'un fournisseur d'IA. Leur ouverture peut permettre à d'autres de comparer les architectures conversationnelles, de reproduire les échecs et de concevoir des interfaces où l'utilisateur peut comprendre et rectifier l'état conservé.

La contribution à publier peut rester petite : contrôleur, journal, simulateur, scénarios synthétiques et résultats. Le modèle conversationnel complet et les données de production ne sont pas nécessaires pour partager ce mécanisme. La licence du code doit être décidée avant publication ; ce texte ne constitue pas une release logicielle.
