/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import type { ClassifierRule, FileDescriptor, MetadataRule, RuleProfile } from "./types";

export function profileExcludes(profile: RuleProfile, filePath: string): boolean {
  const exclude = profile.exclude;
  const folders = Array.isArray(exclude) ? exclude : exclude?.folders ?? [];
  return folders.some((folder) => isInFolder(filePath, folder, true));
}

export function ruleApplies(rule: MetadataRule, filePath: string): boolean {
  const folder = rule.target?.folder;
  if (!folder) return true;
  return isInFolder(filePath, folder, rule.target?.recursive !== false);
}

export function classifierApplies(classifier: ClassifierRule, file: FileDescriptor): boolean {
  const condition = classifier.if ?? {};
  if (condition.folder && !normalize(file.path).toLowerCase().includes(normalize(condition.folder).toLowerCase())) return false;
  const needles = Array.isArray(condition.filenameContains)
    ? condition.filenameContains
    : condition.filenameContains
      ? [condition.filenameContains]
      : [];
  return !needles.length || needles.some((needle) => file.basename.toLowerCase().includes(String(needle).toLowerCase()));
}

export function getApplicableProfiles(profiles: RuleProfile[], filePath: string): RuleProfile[] {
  return profiles.filter((profile) => {
    if (profile.enabled === false || profileExcludes(profile, filePath)) return false;
    const rules = profile.rules ?? [];
    if (rules.length) return rules.some((rule) => ruleApplies(rule, filePath));
    return (profile.classifiers?.length ?? 0) > 0;
  });
}

function isInFolder(filePath: string, folder: string, recursive: boolean): boolean {
  const path = normalize(filePath);
  const target = normalize(folder).replace(/\/$/, "");
  const parent = path.split("/").slice(0, -1).join("/");
  return recursive ? path === target || path.startsWith(`${target}/`) : parent === target;
}

function normalize(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\//, "");
}
