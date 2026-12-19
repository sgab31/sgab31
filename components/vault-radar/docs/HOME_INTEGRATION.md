# Contrat HealthSummary v1

`SgaVaultRadarPlugin.getHealthSummary(now?)` retourne un résumé du dernier résultat en mémoire. Cet appel ne lance jamais de scan du Vault. `getHomeSummary()` est conservé comme alias de compatibilité.

Champs stables :

- `contractVersion: 1`
- `available`, `stale`, `reason?`
- `source: "sga-vault-radar"`, `generatedAt`
- `alerts`, `brokenLinks`, `metadataIssues`, `scannedFiles`
- `limited`, `scopeIncomplete`, `missingFolders`

Avant un calcul demandé par l'utilisateur, le résultat est `available: false`, `reason: "not-ready"`. Un résultat âgé de plus de 30 minutes est indisponible avec `stale: true`. Les dossiers configurés absents sont signalés dans `missingFolders`; ils ne provoquent pas de scan supplémentaire.

Home appelle ce contrat en priorité. Il n'exécute son fallback local que si l'instance Radar est absente, désactivée, non prête, périmée, en erreur ou renvoie une valeur inexploitable.