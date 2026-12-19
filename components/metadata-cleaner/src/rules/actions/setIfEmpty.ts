import type { RuleAction } from "../../types";
import { isEmpty } from "../../utils/value";

export const setIfEmptyAction: RuleAction = {
  name: "set-if-empty",
  execute({ field, value, yaml }) {
    const before = yaml[field];
    if (!isEmpty(before)) return { changed: false };
    yaml[field] = value;
    return { changed: true, before, after: value, label: `${field} défini si vide` };
  }
};
