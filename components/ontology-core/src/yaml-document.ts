/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */
import { isMap, parseDocument } from "yaml";

export function serializeFrontmatterPreservingComments(metadata: Record<string, unknown>, originalFrontmatter: string): string | undefined {
  try {
    const document = parseDocument(originalFrontmatter, { keepSourceTokens: true });
    if (document.errors.length || !isMap(document.contents)) return undefined;
    const map = document.contents;
    const wanted = new Set(Object.keys(metadata));
    for (const pair of [...map.items]) {
      const key = String(pair.key);
      if (!wanted.has(key)) document.delete(key);
    }
    for (const [key, value] of Object.entries(metadata)) document.set(key, value);
    const pairs = new Map(map.items.map((pair) => [String(pair.key), pair]));
    map.items = Object.keys(metadata).map((key) => pairs.get(key)).filter((pair): pair is NonNullable<typeof pair> => !!pair);
    return document.toString({ lineWidth: 0 }).trimEnd();
  } catch {
    return undefined;
  }
}

export function renderMarkdownWithFrontmatter(frontmatter: string, body: string): string {
  return `---\n${frontmatter.trimEnd()}\n---\n${body.replace(/^\n/, "")}`;
}
