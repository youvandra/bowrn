export type Part = { html: string; code?: never } | { code: string; html?: never };

/** One page of the website that is written in `content/`: a legal text, or a guide that answers one question. */
export interface Document {
  path: string;
  title: string;
  lead: string;
  parts: Part[];
  /** The page as Markdown, for people who hand it to a program. */
  source: string;
  /** The day its facts were last checked. Only guides have one. */
  checkedOn?: string;
}

/** The documentation: one Markdown file, and the same text cut at its headings. */
export interface Guide {
  path: string;
  source: string;
  parts: { title: string; text: string }[];
}
