export type Part = { html: string; code?: never } | { code: string; html?: never };

/** One page of the website that is written in `content/`. */
export interface Document {
  path: string;
  /** Whether it belongs to the developer documentation. */
  isGuide: boolean;
  title: string;
  lead: string;
  parts: Part[];
  /** The page as Markdown, for people who hand it to a program. */
  source: string;
}
