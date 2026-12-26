import documents from "virtual:documents";
import type { MouseEvent } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import { Code } from "../ui/Code.tsx";
import { useCopy } from "../ui/copy.ts";
import type { Document } from "./documents.ts";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { Opening, Site, TextPage } from "./Site.tsx";

const guides = documents.filter(({ isGuide }) => isGuide);

/** A page from `content/`: a guide with the others beside it, or a legal text on its own. */
export function DocumentPage() {
  const { pathname } = useLocation();
  const shown = documents.find(({ path }) => path === pathname);
  if (!shown) return <NotFoundPage />;
  const { title, lead, isGuide } = shown;
  if (!isGuide) {
    return (
      <TextPage title={title} lead={lead}>
        <Text document={shown} />
      </TextPage>
    );
  }
  const next = guides[guides.indexOf(shown) + 1];
  return (
    <Site title={title}>
      <div className="grid gap-x-16 gap-y-10 max-md:grid-cols-[minmax(0,1fr)] md:grid-cols-[12rem_minmax(0,44rem)]">
        <nav
          aria-label="Documentation"
          className="flex flex-wrap content-start gap-x-1 self-start max-md:-mx-3 md:sticky md:top-8 md:-ml-3 md:grid"
        >
          {guides.map(({ path, title }) => (
            <NavLink
              key={path}
              to={path}
              className="rounded-control px-3 py-2.5 text-ink-2 hover:text-ink aria-[current=page]:bg-sunken aria-[current=page]:font-medium aria-[current=page]:text-ink"
            >
              {title}
            </NavLink>
          ))}
        </nav>
        <article key={shown.path} className="min-w-0">
          <Opening title={title} lead={lead} />
          <Text document={shown} />
          <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-line border-t pt-5">
            <CopyPage source={shown.source} />
            {next && (
              <NavLink to={next.path} className="py-2.5 font-medium underline-offset-4 hover:underline">
                Next: {next.title}
              </NavLink>
            )}
          </div>
        </article>
      </div>
    </Site>
  );
}

function Text({ document: { parts } }: { document: Document }) {
  const navigate = useNavigate();
  // Links inside the text are plain ones. Those that stay here need no new page load.
  const follow = (event: MouseEvent) => {
    const link = (event.target as Element).closest("a");
    const isPlain = !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    if (!link || !isPlain || link.origin !== location.origin) return;
    event.preventDefault();
    navigate(link.pathname + link.hash);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only watches the links inside
    // biome-ignore lint/a11y/useKeyWithClickEvents: a link pressed with the keyboard is a click as well
    <div onClick={follow} className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {parts.map(({ html, code }) =>
        code === undefined ? (
          // biome-ignore lint/security/noDangerouslySetInnerHtml: written by us in content/, made at build time
          <div key={html} className="prose min-w-0" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <Code key={code} code={code} />
        ),
      )}
    </div>
  );
}

function CopyPage({ source }: { source: string }) {
  const { result, copy } = useCopy(source);
  return (
    <button type="button" onClick={copy} className="py-2.5 text-ink-2 hover:text-ink">
      {result === "copied" ? "Page Copied" : "Copy Page as Markdown"}
    </button>
  );
}
