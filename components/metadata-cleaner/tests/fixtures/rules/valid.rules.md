schemaFix:
  addRequired: true
  coerceLists: true
  normalizeEnums: true
rules:
  - name: Projets
    target: { folder: 08_Projects, recursive: true }
    set:
      type: { mode: replace, value: projet }
      titre: { mode: from-filename }
      statut: { mode: set-if-empty, value: actif }
      cssclasses: { mode: ensure-list, value: type-projet }
