# Knowledge Curator — exact normalized duplicate detection

Five original TypeScript files extracted from Knowledge Curator 0.0.6, preserving its existing MIT license and original copyright. No note collection or personal data.

Input: note records supplied by the caller. Normalize by removing YAML frontmatter, HTML comments and whitespace differences and applying Unicode NFKC; group nonempty bodies by a deterministic 64-bit FNV-style fingerprint, then verify equality of the complete normalized text before producing duplicate groups. The algorithm reports candidate groups; it never deletes or edits files.

Important: equality is defined on normalized bodies, not on the original documents, meanings, provenance, metadata or formatting. Normalization can discard meaningful distinctions, e.g. code whitespace or comments, so a group does not authorize removal. Fingerprints are not cryptographic or privacy-preserving anonymization. Human review remains necessary.

Run `npm test` with Node 24; no external runtime dependencies. The test-only Node import hook resolves original extensionless TypeScript imports. Five synthetic tests passed under Node 24.24.0 (four cases ported from the original isolated Vitest tests, one additional non-mutation case). This is not a full plugin build, type-check or test suite. Node's transform-types option is experimental. Keep the existing MIT license.

Candidate component 0.1.0; parent project version 0.0.6 remains unchanged.
