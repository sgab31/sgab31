import type { RuleAction } from "../../types";

export const fromFilenameAction: RuleAction = {
  name: "from-filename",
  execute({ field, yaml, file }) {
    const before = yaml[field];
    const after = file.basename;
    if (before === after) return { changed: false };
    yaml[field] = after;
    return { changed: true, before, after, label: `${field} depuis nom de fichier` };
  }
};
