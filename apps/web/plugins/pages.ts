import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build, type Plugin, type ResolvedConfig } from "vite";
import { PAGES, type Page } from "../src/site/pages.ts";
import { readDocuments, valuesOf } from "./documents.ts";

const PLACE = "<!-- page -->";
const EMPTY = '<div id="root"></div>';
const LOST = "/404";
const WALLET = "/app";
const PAY = "/pay";
/** What these show depends on who looks, so they are written without content. */
const EMPTY_PAGES = new Set([WALLET, PAY]);

interface Written extends Page {
  /** The same page for programs. */
  markdown?: string;
  /** Kept out of search engines. */
  isHidden?: boolean;
  /** Set on a page that answers one question. */
  guide?: { question: string; checkedOn: string };
}

function pagesOf(mode: string): Record<string, Written> {
  const documents = readDocuments(valuesOf(mode)).map(
    ({ path, title, lead, checkedOn }): [string, Written] => [
      path,
      {
        title: `${title} · bowrn`,
        description: lead,
        markdown: `${path}.md`,
        ...(checkedOn && { guide: { question: title, checkedOn } }),
      },
    ],
  );
  return {
    ...PAGES,
    "/docs": { ...PAGES["/docs"], markdown: "/bowrn.md" },
    ...Object.fromEntries(documents),
    [WALLET]: { title: "Wallet · bowrn", description: PAGES["/"].description, isHidden: true },
    [PAY]: {
      title: "Pay with USDC · bowrn",
      description: "Someone asks you for USDC on Stellar. Pay from any wallet or exchange, without a memo.",
      isHidden: true,
    },
    [LOST]: { title: "Not found · bowrn", description: PAGES["/"].description, isHidden: true },
  };
}

const quoted = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** For programs that ask what a page is. It is data, so the policy against inline scripts lets it be. */
function factsOf(path: string, { description, guide }: Written, site: string): string | undefined {
  const bowrn = { "@type": "Organization", name: "bowrn", url: `${site}/`, logo: `${site}/icon-512.png` };
  const image = `${site}/preview.jpg`;
  const facts =
    path === "/"
      ? {
          "@type": "SoftwareApplication",
          name: "bowrn",
          url: `${site}/`,
          description,
          applicationCategory: "FinanceApplication",
          operatingSystem: "Web",
          image,
          publisher: bowrn,
        }
      : guide && {
          "@type": "Article",
          headline: guide.question,
          description,
          dateModified: guide.checkedOn,
          mainEntityOfPage: `${site}${path}`,
          image,
          author: bowrn,
          publisher: bowrn,
        };
  return facts && JSON.stringify({ "@context": "https://schema.org", ...facts }).replaceAll("<", "\\u003c");
}

function headOf(path: string, page: Written, site: string): string {
  const { title, description, markdown, isHidden, guide } = page;
  const facts = factsOf(path, page, site);
  const url = `${site}${path}`;
  const tags = [
    `<title>${quoted(title)}</title>`,
    `<meta name="description" content="${quoted(description)}" />`,
    ...(isHidden ? ['<meta name="robots" content="noindex" />'] : [`<link rel="canonical" href="${url}" />`]),
    ...(markdown ? [`<link rel="alternate" type="text/markdown" href="${markdown}" />`] : []),
    `<meta property="og:type" content="${guide ? "article" : "website"}" />`,
    '<meta property="og:site_name" content="bowrn" />',
    `<meta property="og:title" content="${quoted(title)}" />`,
    `<meta property="og:description" content="${quoted(description)}" />`,
    ...(isHidden ? [] : [`<meta property="og:url" content="${url}" />`]),
    `<meta property="og:image" content="${site}/preview.jpg" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="The USDC wallet that’s born open, above a wall of letterboxes. One is open, with a coin inside." />',
    '<meta name="twitter:card" content="summary_large_image" />',
    ...(facts ? [`<script type="application/ld+json">${facts}</script>`] : []),
  ];
  return tags.join("\n    ");
}

const fileOf = (path: string) => (path === "/" ? "index.html" : `${path.slice(1)}.html`);

/** Builds the pages once more for Node, and answers with the function that writes one as HTML. */
async function renderer(root: string, mode: string): Promise<(path: string) => Promise<string>> {
  const outDir = resolve(root, "../../node_modules/.cache/bowrn-pages", String(process.pid));
  await build({
    root,
    mode,
    logLevel: "warn",
    build: { ssr: "src/prerender.tsx", outDir, emptyOutDir: true, copyPublicDir: false },
  });
  const { render } = await import(pathToFileURL(join(outDir, "prerender.js")).href);
  return render;
}

async function write(root: string, mode: string, folder: string, warn: (text: string) => void) {
  const { site, api, sponsor } = valuesOf(mode);
  const template = readFileSync(join(folder, "index.html"), "utf8");
  if (!template.includes(PLACE) || !template.includes(EMPTY))
    throw new Error("index.html has no place for the pages.");
  // A copy that only checks the code has no settings yet, and the pages cannot run without them.
  const render = api && sponsor ? await renderer(root, mode) : undefined;
  if (!render) warn("No service or sponsor is set, so the pages have a head and no content.");
  for (const [path, page] of Object.entries(pagesOf(mode))) {
    const content = render && !EMPTY_PAGES.has(path) ? await render(path) : "";
    const html = template
      .replace(PLACE, () => headOf(path, page, site))
      .replace(EMPTY, () => `<div id="root">${content}</div>`);
    const file = join(folder, fileOf(path));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  }
}

/** The file that answers a request, as in `deploy/server/Caddyfile`. */
function answerTo(url: string, folder: string): string | undefined {
  const { pathname } = new URL(url, "http://localhost");
  if (pathname === "/") return pathname;
  if (pathname === WALLET || pathname.startsWith(`${WALLET}/`)) return `${WALLET}.html`;
  return [pathname, `${pathname}.html`].find((path) =>
    statSync(join(folder, path), { throwIfNoEntry: false })?.isFile(),
  );
}

/**
 * Writes every page of the website as its own HTML file, with its own title and preview. The wallet gets an empty one,
 * because all it shows depends on its owner. `vite preview` then answers the way the server does.
 */
export function pages(): Plugin {
  let config: ResolvedConfig;
  return {
    name: "bowrn-pages",
    configResolved(resolved) {
      config = resolved;
    },
    transformIndexHtml(html, { server }) {
      return server ? html.replace(PLACE, headOf("/", PAGES["/"], valuesOf(config.mode).site)) : html;
    },
    async closeBundle() {
      const { root, mode, build } = config;
      if (!build.ssr) await write(root, mode, resolve(root, build.outDir), (text) => this.warn(text));
    },
    configurePreviewServer({ middlewares, config: { root, build, preview } }) {
      const folder = resolve(root, build.outDir);
      const elsewhere = Object.keys(preview.proxy ?? {});
      middlewares.use((request, response, next) => {
        const { url = "/" } = request;
        // What belongs to the service goes on to it.
        if (elsewhere.some((start) => url.startsWith(start))) return next();
        const answer = answerTo(url, folder);
        if (answer) {
          request.url = answer;
          return next();
        }
        for (const [name, value] of Object.entries(preview.headers))
          if (value !== undefined) response.setHeader(name, value);
        response.writeHead(404, { "content-type": "text/html; charset=utf-8" });
        response.end(readFileSync(join(folder, fileOf(LOST))));
      });
    },
  };
}
