export interface NoteDocument {
  readonly path: string;
  readonly basename: string;
  readonly folder: string;
  readonly mtime: number;
  readonly size: number;
  readonly content: string;
}
