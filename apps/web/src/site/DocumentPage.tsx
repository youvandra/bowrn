import documents from "virtual:documents";
import type { MouseEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { Code } from "../ui/Code.tsx";
import type { Document } from "./documents.ts";
import { NotFoundPage } from "./NotFoundPage.tsx";
import { TextPage } from "./Site.tsx";

/** A text from `content/`: a guide, or a legal page. */
export function DocumentPage() {
  const { pathname } = useLocation();
  const shown = documents.find(({ path }) => path === pathname);
  if (!shown) return <NotFoundPage />;
  return (
    <TextPage title={shown.title} lead={shown.lead}>
      <Text document={shown} />
    </TextPage>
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
