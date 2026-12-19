import type { RuleAction } from "../../types";
import { asList, uniqueList } from "../../utils/value";

export const ensureListAction: RuleAction = {
  name: "ensure-list",
  execute({ field, value, yaml }) {
    const before = yaml[field];
    const next = uniqueList([...asList(before), ...asList(value)]);
    if (JSON.stringify(before) === JSON.stringify(next)) return { changed: false };
    yaml[field] = next;
    return { changed: true, before, after: next, label: `valeur(s) ajoutée(s) à ${field}` };
  }
};
