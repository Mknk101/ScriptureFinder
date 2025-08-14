export type ScriptureResult = {
  book?: string;
  chapter_start?: number;
  verse_start?: number;
  chapter_end?: number;
  verse_end?: number;
  reference?: string;
  excerpt?: string;
  confidence?: number;
  location?: string;
};