include: [ProfilAbsent]
rules:
  - name: Invalide
    target: { folder: DossierAbsent }
    set:
      type: { mode: magie, value: documentation }
      cssclasses: { mode: replace, value: type-x }
      propriete_absente: x
