import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Marked, type Token, type Tokens, type TokensList } from "marked";
import { loadEnv, type Plugin } from "vite";
import sdk from "../../../packages/sdk/package.json" with { type: "json" };
import { ERRORS } from "../../../packages/sdk/src/errors.ts";
import type { Document, Part } from "../src/site/documents.ts";

const ROOT = join(import.meta.dirname, "..");
const DOCS = ["quickstart", "concepts", "keys", "payments", "errors", "api", "testnet", "security"];
const LEGAL = ["terms", "privacy", "risks"];
const ADDRESS = "virtual:documents";
const PACKAGE = `bowrn-sdk-${sdk.version}.tgz`;

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const marked = new Marked({
  renderer: {
    heading({ tokens, depth, text }) {
      return `<h${depth} id="${slug(text)}">${this.parser.parseInline(tokens)}</h${depth}>`;
    },
    table({ header, rows }) {
      const cells = (row: Tokens.TableCell[], tag: "th" | "td") =>
        `<tr>${row.map(({ tokens }) => `<${tag}>${this.parser.parseInline(tokens)}</${tag}>`).join("")}</tr>`;
      const head = header.some(({ text }) => text) ? `<thead>${cells(header, "th")}</thead>` : "";
      const body = rows.map((row) => cells(row, "td")).join("");
      // A wide table scrolls by itself, also with the keyboard.
      return `<div class="wide" tabindex="0" role="group" aria-label="Table"><table>${head}<tbody>${body}</tbody></table></div>`;
    },
  },
});

type Values = Record<"api" | "sponsor" | "site" | "sdk" | "errors" | "contact", string>;

/** What the pages say about this very build, so an address or a code is written down once. */
function valuesOf(mode: string): Values {
  const env = { ...loadEnv(mode, ROOT, "VITE_"), ...process.env };
  const site = (env.VITE_SITE || "http://localhost:5173").replace(/\/$/, "");
  const support = env.VITE_SUPPORT_EMAIL;
  const rows = Object.entries(ERRORS).map(
    ([code, { message, retryable }]) => `| \`${code}\` | ${message} | ${retryable ? "yes" : "no"} |`,
  );
  return {
    api: env.VITE_BOWRN_API ?? "",
    sponsor: env.VITE_BOWRN_SPONSOR ?? "",
    site,
    sdk: `${site}/${PACKAGE}`,
    errors: ["| Code | Meaning | Retryable |", "| --- | --- | --- |", ...rows].join("\n"),
    contact: support
      ? `## Contact\n\nWrite to [${support}](mailto:${support}).`
      : "## Contact\n\nThis beta has no support address yet.",
  };
}

const fill = (text: string, values: Values) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const value = values[name as keyof Values];
    if (value === undefined) throw new Error(`The documents use an unknown value: ${name}`);
    return value;
  });

/** Code is kept apart from the text, because the page adds a button to copy it. */
function partsOf(tokens: Token[], links: TokensList["links"]): Part[] {
  const parts: Part[] = [];
  let text: Token[] = [];
  const flush = () => {
    if (text.length > 0) parts.push({ html: marked.parser(Object.assign(text, { links })) });
    text = [];
  };
  for (const token of tokens) {
    if (token.type !== "code") {
      text.push(token);
      continue;
    }
    flush();
    parts.push({ code: (token as Tokens.Code).text });
  }
  flush();
  return parts;
}

function read(folder: string, name: string, values: Values): Document {
  const source = fill(readFileSync(join(ROOT, "content", folder, `${name}.md`), "utf8"), values);
  const tokens = marked.lexer(source).filter(({ type }) => type !== "space");
  const [title, lead, ...rest] = tokens;
  if (title?.type !== "heading" || lead?.type !== "paragraph")
    throw new Error(`${name}.md has to begin with a title and one paragraph.`);
  return {
    path: folder === "docs" ? `/docs/${name}` : `/${name}`,
    isGuide: folder === "docs",
    title: (title as Tokens.Heading).text,
    lead: (lead as Tokens.Paragraph).text,
    parts: partsOf(rest, marked.lexer(source).links),
    source,
  };
}

const readAll = (values: Values) => [
  ...DOCS.map((name) => read("docs", name, values)),
  ...LEGAL.map((name) => read("legal", name, values)),
];

/** The same pages for programs: Markdown beside every page, an index for agents, and the site's own lists. */
function filesOf(documents: Document[], { site }: Values): Map<string, string> {
  const line = ({ path, title, lead }: Document) => `- [${title}](${site}${path}.md): ${lead}`;
  const index = `# bowrn

> bowrn is a USDC wallet on Stellar that is born open. Its TypeScript SDK opens a USDC address before its owner holds any XLM. Testnet only.

- Never print or commit the key file.
- When a payment is \`pending\`, resume it. A new payment could pay twice.
- Set \`limits\` yourself. Never copy them from the service's answer.

## Docs

${documents
  .filter(({ isGuide }) => isGuide)
  .map(line)
  .join("\n")}

## Optional

${documents
  .filter(({ isGuide }) => !isGuide)
  .map(line)
  .join("\n")}
`;
  const pages = ["/", "/developers", "/help", "/status", ...documents.map(({ path }) => path)];
  const map = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((path) => `<url><loc>${site}${path}</loc></url>`).join("\n")}
</urlset>
`;
  return new Map([
    ...documents.map(({ path, source }) => [`${path}.md`, source] as const),
    ["/llms.txt", index],
    ["/sitemap.xml", map],
    ["/robots.txt", `User-agent: *\nDisallow: /app\nSitemap: ${site}/sitemap.xml\n`],
  ]);
}

/** Turns `content/` into the pages of the website, and packs the SDK that the quickstart installs. */
export function documents(): Plugin {
  let values: Values;
  let folder: string;
  return {
    name: "bowrn-documents",
    configResolved(config) {
      values = valuesOf(config.mode);
      folder = join(config.root, config.build.outDir);
    },
    resolveId: (id) => (id === ADDRESS ? `\0${ADDRESS}` : undefined),
    load(id) {
      if (id !== `\0${ADDRESS}`) return undefined;
      for (const name of DOCS) this.addWatchFile(join(ROOT, "content/docs", `${name}.md`));
      for (const name of LEGAL) this.addWatchFile(join(ROOT, "content/legal", `${name}.md`));
      return `export default ${JSON.stringify(readAll(values))}`;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const file = filesOf(readAll(values), values).get(request.url ?? "");
        if (file === undefined) return next();
        response.setHeader("content-type", "text/plain; charset=utf-8");
        response.end(file);
      });
    },
    generateBundle() {
      for (const [path, source] of filesOf(readAll(values), values))
        this.emitFile({ type: "asset", fileName: path.slice(1), source });
    },
    closeBundle() {
      const at = { cwd: join(ROOT, "../../packages/sdk"), stdio: "ignore" } as const;
      mkdirSync(folder, { recursive: true });
      execFileSync("npm", ["run", "build"], at);
      execFileSync("npm", ["pack", "--pack-destination", folder], at);
    },
  };
}
