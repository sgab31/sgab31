import type { RuleAction } from "../../types";

export const fromPathSegmentAction: RuleAction = {
  name: "from-path-segment",
  execute({ field, yaml, file, value }) {
    const cfg = typeof value === "object" && value && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const base = typeof cfg.base === "string" ? cfg.base : "";
    const index = Number(cfg.index ?? 0);
    const relative = base && file.path.startsWith(base + "/") ? file.path.slice(base.length + 1) : file.path;
    const folders = relative.split("/").slice(0, -1);
    let after = folders[index] ?? "";
    if (cfg.transform === "slug-lower") after = after.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "_");
    const before = yaml[field];
    if (!after || before === after) return { changed: false };
    yaml[field] = after;
    return { changed: true, before, after, label: `${field} depuis chemin` };
  }
};
