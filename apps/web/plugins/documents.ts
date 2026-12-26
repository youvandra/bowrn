import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Marked, type Token, type Tokens, type TokensList } from "marked";
import { loadEnv, type Plugin } from "vite";
import sdk from "../../../packages/sdk/package.json" with { type: "json" };
import { ERRORS } from "../../../packages/sdk/src/errors.ts";
import type { Document, Guide, Part } from "../src/site/documents.ts";

const ROOT = join(import.meta.dirname, "..");
const LEGAL = ["terms", "privacy", "risks"];
/** One question each. A new wording of the same question belongs on the page that answers it. */
const GUIDES = [
  "receive-usdc-without-xlm",
  "usdc-withdrawal-to-stellar-failed",
  "xlm-needed-for-usdc",
  "usdc-stellar-memo",
  "sponsor-usdc-users",
];
const DOCUMENTS = "virtual:documents";
const GUIDE = "virtual:guide";
const GUIDE_PATH = "/bowrn.md";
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

const REPOSITORY = "https://github.com/youvandra/bowrn";

type Values = Record<
  "api" | "sponsor" | "site" | "sdk" | "errors" | "contact" | "support" | "network" | "today" | "where",
  string
> & {
  /** Where the wallet of this build keeps its keys. Texts for the other kind are left out. */
  keys: "email" | "browser";
};

/** Whether somebody with real USDC can use bowrn yet. The guides say so, since people arrive there with real money. */
const TODAY = {
  testnet:
    "**bowrn runs on Stellar’s testnet today.** You can [try all of it with test money](/app). Do not send real USDC to a testnet address: the real network does not know it.",
  mainnet: "[Open an address](/app) to start.",
};

/** What the pages say about this very build, so an address or a code is written down once. */
export function valuesOf(mode: string): Values {
  const env = { ...loadEnv(mode, ROOT, "VITE_"), ...process.env };
  const site = (env.VITE_SITE || "http://localhost:5173").replace(/\/$/, "");
  const support = env.VITE_SUPPORT_EMAIL;
  const isMainnet = env.VITE_BOWRN_NETWORK === "mainnet";
  const rows = Object.entries(ERRORS).map(
    ([code, { message, retryable }]) => `| \`${code}\` | ${message} | ${retryable ? "yes" : "no"} |`,
  );
  return {
    api: env.VITE_BOWRN_API ?? "",
    sponsor: env.VITE_BOWRN_SPONSOR ?? "",
    site,
    sdk: `${site}/${PACKAGE}`,
    errors: ["| Code | Meaning | Retryable |", "| --- | --- | --- |", ...rows].join("\n"),
    support: support ?? "",
    network: isMainnet ? "" : " Testnet only.",
    today: isMainnet ? TODAY.mainnet : TODAY.testnet,
    where: isMainnet ? "" : ", on the testnet for now",
    contact: support
      ? `## Contact\n\nWrite to [${support}](mailto:${support}).`
      : `## Contact\n\nAsk or report a problem in [an issue on GitHub](${REPOSITORY}/issues). It is public, so leave out your key.`,
    keys: env.VITE_PRIVY_APP_ID ? "email" : "browser",
  };
}

/** `{{#email}}…{{/email}}` stays only where people sign in with an email, and `browser` only where they do not. */
const fill = (text: string, values: Values) =>
  text
    .replace(/\{\{#(email|browser)\}\}(\n?)([\s\S]*?)\{\{\/\1\}\}\2/g, (_, keys, _line, part) =>
      keys === values.keys ? part : "",
    )
    .replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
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

const contentOf = (path: string, values: Values) =>
  fill(readFileSync(join(ROOT, "content", path), "utf8"), values);

/** A page made of one text. A guide ends with the day its facts were checked. */
function readDocument(folder: "legal" | "guides", name: string, values: Values): Document {
  const source = contentOf(`${folder}/${name}.md`, values);
  const checkedOn = /^Checked on (\d{4}-\d{2}-\d{2})\.$/m.exec(source)?.[1];
  if (folder === "guides" && !checkedOn) throw new Error(`${name}.md does not say when it was checked.`);
  const tokens = marked.lexer(source).filter(({ type }) => type !== "space");
  const [title, lead, ...rest] = tokens;
  if (title?.type !== "heading" || lead?.type !== "paragraph")
    throw new Error(`${name}.md has to begin with a title and one paragraph.`);
  return {
    path: folder === "legal" ? `/${name}` : `/guides/${name}`,
    title: (title as Tokens.Heading).text,
    lead: (lead as Tokens.Paragraph).text,
    parts: partsOf(rest, marked.lexer(source).links),
    source,
    ...(checkedOn && { checkedOn }),
  };
}
const readLegal = (values: Values) => LEGAL.map((name) => readDocument("legal", name, values));
const readGuides = (values: Values) => GUIDES.map((name) => readDocument("guides", name, values));
export const readDocuments = (values: Values) => [...readGuides(values), ...readLegal(values)];

/** The whole documentation: one file to hand to an agent, shown on the page as it is. */
function readGuide(values: Values): Guide {
  const source = contentOf("bowrn.md", values);
  const parts = source.split(/^(?=## )/m).map((text) => ({ title: text.match(/^#+ (.+)/)?.[1] ?? "", text }));
  return { path: GUIDE_PATH, source, parts };
}

/** Search engines and agents may read everything here and answer with it. The wallet has nothing to read. */
const robots = (site: string) => `User-agent: *
Content-Signal: search=yes, ai-input=yes
Allow: /
Disallow: /app

Sitemap: ${site}/sitemap.xml
`;

/** Where to report a hole, as RFC 9116 asks. It has to end, so every release renews it. */
const security = (contact: string) => `Contact: mailto:${contact}
Expires: ${new Date(Date.now() + 365 * 86_400_000).toISOString()}
Preferred-Languages: en
`;

/** The same texts for programs, an index for agents, and the site's own lists. */
function filesOf(values: Values): Map<string, string> {
  const { site, support: contact, network } = values;
  const legal = readLegal(values);
  const guides = readGuides(values);
  const listed = (documents: Document[]) =>
    documents.map(({ path, title, lead }) => `- [${title}](${site}${path}.md): ${lead}`).join("\n");
  const index = `# bowrn

> bowrn is a USDC wallet on Stellar that is born open. Its TypeScript SDK opens a USDC address before its owner holds any XLM.${network}

A new Stellar address refuses USDC until it holds 1.5 XLM. bowrn covers that reserve when the address opens. The first 0.25 USDC to arrive pays the opening fee and brings 1.6 XLM. An address nobody uses for 30 days is paused and closes a day later. Its owner owes nothing.

## Docs

- [bowrn](${site}${GUIDE_PATH}): the whole documentation in one file, written to be handed to an agent

## Guides

${listed(guides)}

## Website

- [Docs and help](${site}/docs): the same file on a page, a program that runs in the browser, and answers for people
- [Status](${site}/status): whether the service and Stellar answer right now
- [Wallet](${site}/app): opens an address on the testnet

## Optional

${listed(legal)}
`;
  const pages: Pick<Document, "path" | "checkedOn">[] = [
    ...["/", "/docs", "/guides", "/status"].map((path) => ({ path })),
    ...guides,
    ...legal,
  ];
  const entryOf = ({ path, checkedOn }: (typeof pages)[number]) =>
    `<url><loc>${site}${path}</loc>${checkedOn ? `<lastmod>${checkedOn}</lastmod>` : ""}</url>`;
  const map = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(entryOf).join("\n")}
</urlset>
`;
  return new Map([
    [GUIDE_PATH, readGuide(values).source],
    // The name some agents try first.
    ["/llms-full.txt", readGuide(values).source],
    ...[...guides, ...legal].map(({ path, source }) => [`${path}.md`, source] as const),
    ["/llms.txt", index],
    ["/sitemap.xml", map],
    ["/robots.txt", robots(site)],
    ...(contact ? [["/.well-known/security.txt", security(contact)] as const] : []),
  ]);
}

/** Turns `content/` into the pages of the website, and packs the SDK that the quickstart installs. */
export function documents(): Plugin {
  let values: Values;
  let folder: string;
  /** The same content is built a second time, to write the pages as HTML. Files are made once. */
  let isPage: boolean;
  return {
    name: "bowrn-documents",
    configResolved(config) {
      values = valuesOf(config.mode);
      folder = resolve(config.root, config.build.outDir);
      isPage = !config.build.ssr;
    },
    resolveId: (id) => (id === DOCUMENTS || id === GUIDE ? `\0${id}` : undefined),
    load(id) {
      if (id === `\0${GUIDE}`) {
        this.addWatchFile(join(ROOT, "content/bowrn.md"));
        return `export default ${JSON.stringify(readGuide(values))}`;
      }
      if (id !== `\0${DOCUMENTS}`) return undefined;
      for (const name of LEGAL) this.addWatchFile(join(ROOT, "content/legal", `${name}.md`));
      for (const name of GUIDES) this.addWatchFile(join(ROOT, "content/guides", `${name}.md`));
      return `export default ${JSON.stringify(readDocuments(values))}`;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const file = filesOf(values).get(request.url ?? "");
        if (file === undefined) return next();
        response.setHeader("content-type", "text/plain; charset=utf-8");
        response.end(file);
      });
    },
    generateBundle() {
      if (!isPage) return;
      for (const [path, source] of filesOf(values))
        this.emitFile({ type: "asset", fileName: path.slice(1), source });
    },
    closeBundle() {
      if (!isPage) return;
      const at = { cwd: join(ROOT, "../../packages/sdk"), stdio: "ignore" } as const;
      mkdirSync(folder, { recursive: true });
      execFileSync("npm", ["run", "build"], at);
      execFileSync("npm", ["pack", "--pack-destination", folder], at);
    },
  };
}
