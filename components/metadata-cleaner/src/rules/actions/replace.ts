import type { RuleAction } from "../../types";

export const replaceAction: RuleAction = {
  name: "replace",
  execute({ field, value, yaml }) {
    const before = yaml[field];
    if (before === value) return { changed: false };
    yaml[field] = value;
    return { changed: true, before, after: value, label: `${field} remplacé` };
  }
};
