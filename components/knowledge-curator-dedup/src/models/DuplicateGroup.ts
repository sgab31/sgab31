export interface DuplicateMember {
  readonly path: string;
  readonly basename: string;
  readonly size: number;
  readonly mtime?: number;
}

export interface DuplicateGroup {
  readonly fingerprint: string;
  readonly normalizedLength: number;
  readonly members: readonly DuplicateMember[];
}
