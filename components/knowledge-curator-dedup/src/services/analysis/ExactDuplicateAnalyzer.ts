import type { DuplicateGroup } from "../../models/DuplicateGroup";
import type { NoteDocument } from "../../models/NoteDocument";
import { fnv1a64 } from "../../utils/hash";
import { NoteNormalizer } from "../notes/NoteNormalizer";

interface Candidate {
  readonly note: NoteDocument;
  readonly normalizedText: string;
}

export class ExactDuplicateAnalyzer {
  constructor(private readonly normalizer = new NoteNormalizer()) {}

  analyze(notes: readonly NoteDocument[]): readonly DuplicateGroup[] {
    const buckets = new Map<string, Candidate[]>();

    for (const note of notes) {
      const normalized = this.normalizer.normalize(note.content);
      if (normalized.length === 0) continue;

      const fingerprint = fnv1a64(normalized.text);
      const bucket = buckets.get(fingerprint) ?? [];
      bucket.push({ note, normalizedText: normalized.text });
      buckets.set(fingerprint, bucket);
    }

    const groups: DuplicateGroup[] = [];

    for (const [fingerprint, candidates] of buckets) {
      if (candidates.length < 2) continue;

      const equalityGroups = new Map<string, Candidate[]>();
      for (const candidate of candidates) {
        const equal = equalityGroups.get(candidate.normalizedText) ?? [];
        equal.push(candidate);
        equalityGroups.set(candidate.normalizedText, equal);
      }

      for (const equalCandidates of equalityGroups.values()) {
        if (equalCandidates.length < 2) continue;
        const first = equalCandidates[0];
        if (!first) continue;

        groups.push({
          fingerprint,
          normalizedLength: first.normalizedText.length,
          members: equalCandidates
            .map(({ note }) => ({
              path: note.path,
              basename: note.basename,
              size: note.size,
              mtime: note.mtime
            }))
            .sort((left, right) => left.path.localeCompare(right.path))
        });
      }
    }

    return groups.sort((left, right) => {
      const memberDelta = right.members.length - left.members.length;
      return memberDelta !== 0 ? memberDelta : right.normalizedLength - left.normalizedLength;
    });
  }
}
