export interface NormalizedNote {
  readonly text: string;
  readonly length: number;
}

const FRONTMATTER_PATTERN = /^---\s*\n[\s\S]*?\n---(?:\s*\n|$)/;
const HTML_COMMENT_PATTERN = /<!--[\s\S]*?-->/g;
const WHITESPACE_PATTERN = /\s+/g;

export class NoteNormalizer {
  normalize(content: string): NormalizedNote {
    const withoutBom = content.replace(/^\uFEFF/, "");
    const withoutFrontmatter = withoutBom.replace(FRONTMATTER_PATTERN, "");
    const withoutComments = withoutFrontmatter.replace(HTML_COMMENT_PATTERN, " ");
    const text = withoutComments
      .normalize("NFKC")
      .replace(WHITESPACE_PATTERN, " ")
      .trim();

    return { text, length: text.length };
  }
}
