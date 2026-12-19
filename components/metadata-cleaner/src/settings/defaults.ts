export const VERSION = "2.0.1";
export const NEW_BASE = "99_TOOLS/METADATA CLEANER";

export type UnknownPropertyPolicy = "keep" | "report" | "move-to-audit";

export interface MetadataCleanerSettings {
  schemaPath: string;
  rulesFolder: string;
  reportsFolder: string;
  backupsFolder: string;
  unknownPropertyPolicy: UnknownPropertyPolicy;
  excludedFolders: string[];
  debugLogs: boolean;
}

export const DEFAULT_SETTINGS: MetadataCleanerSettings = {
  rulesFolder: `${NEW_BASE}/rules`,
  schemaPath: `${NEW_BASE}/Schema.yaml`,
  reportsFolder: `${NEW_BASE}/reports`,
  backupsFolder: ".obsidian/sga-backups/metadata-cleaner",
  unknownPropertyPolicy: "keep",
  excludedFolders: [],
  debugLogs: false
};

// Secours minimal utilisé uniquement lorsqu'aucun schéma utilisateur valide n'a pu être chargé.
export const DEFAULT_SCHEMA = {
  required: ["création", "modification", "type"],
  optional: ["domaine", "sous_type", "sous_domaine", "statut", "aliases", "tags", "related", "up", "urls", "cssclasses"],
  order: ["création", "modification", "titre", "type", "sous_type", "domaine", "sous_domaine", "statut", "aliases", "tags", "related", "up", "urls", "cssclasses"],
  types: { création: "datetime", modification: "datetime", type: "string", aliases: "list", tags: "list", related: "list", up: "list", urls: "list", cssclasses: "list" },
  formats: {},
  lists: ["aliases", "tags", "related", "up", "urls", "cssclasses"],
  enums: {},
  defaults: {},
  renames: {
    created: "création", creation: "création", updated: "modification", modified: "modification",
    "sous-type": "sous_type", subtype: "sous_type", "sous-domaine": "sous_domaine",
    project_type: "projet_type", "prochaine-action": "prochaine_action", next_action: "prochaine_action",
    URLS: "urls", URL: "urls", url: "urls", cssclass: "cssclasses", cssClass: "cssclasses", cssClasses: "cssclasses"
  }
};
