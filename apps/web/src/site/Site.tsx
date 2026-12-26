import { type ReactNode, useEffect } from "react";
import { Link, NavLink } from "react-router";
import { ButtonLink } from "../ui/Button.tsx";
import { Logo } from "../ui/Logo.tsx";
import { PAGES } from "./pages.ts";

const SMALL_PRINT = [
  ["/docs", "Docs"],
  ["/docs#help", "Help"],
  ["/guides", "Guides"],
  ["/status", "Status"],
  ["/terms", "Terms"],
  ["/privacy", "Privacy"],
  ["/risks", "Risks"],
] as const;

/** The top of every page of the website. */
export const SiteHeader = () => (
  <div className="page flex items-center gap-2 py-5 font-medium">
    <div className="mr-auto shrink-0">
      <Logo />
    </div>
    <nav aria-label="Main">
      <NavLink
        to="/docs"
        className="grid min-h-11 items-center px-2 decoration-2 md:px-4 underline-offset-6 hover:underline aria-[current=page]:underline"
      >
        Docs
      </NavLink>
    </nav>
    <ButtonLink to="/app" size="small">
      Open App
    </ButtonLink>
  </div>
);

export const SiteFooter = () => (
  <div className="page flex flex-wrap items-center justify-between gap-x-10 gap-y-5 border-line border-t py-6 text-ink-2 text-note in-[.on-forest]:border-on-forest-2/30 in-[.on-forest]:text-on-forest-2">
    <nav aria-label="All pages" className="-mx-3 flex flex-wrap">
      {SMALL_PRINT.map(([to, name]) => (
        <Link key={to} to={to} className="px-3 py-2.5 underline-offset-4 hover:underline">
          {name}
        </Link>
      ))}
      <a
        href="https://github.com/youvandra/bowrn"
        target="_blank"
        rel="noreferrer"
        className="px-3 py-2.5 underline-offset-4 hover:underline"
      >
        Source
      </a>
    </nav>
    <p>© 2026 bowrn · Built on Stellar</p>
  </div>
);

interface SiteProps {
  /** Shown in the browser's tab. */
  title: string;
  children: ReactNode;
}

/** The one layout of every page beside the landing page and the wallet. */
export function Site({ title, children }: SiteProps) {
  useEffect(() => {
    document.title = `${title} · bowrn`;
    return () => {
      document.title = PAGES["/"].title;
    };
  }, [title]);
  return (
    <div className="flex min-h-dvh flex-col">
      <header>
        <SiteHeader />
      </header>
      <main className="page flex-1 pt-8 pb-20 md:pt-14 md:pb-28">{children}</main>
      <footer>
        <SiteFooter />
      </footer>
    </div>
  );
}

/** A page made of text: a title, one sentence, and the rest in a column that is easy to read. */
export const TextPage = ({ title, lead, children }: { title: string; lead: string; children: ReactNode }) => (
  <Site title={title}>
    <article className="max-w-[44rem]">
      <Opening title={title} lead={lead} />
      {children}
    </article>
  </Site>
);

const Opening = ({ title, lead }: { title: string; lead: string }) => (
  <div className="mb-10 grid gap-4">
    <h1 className="text-h2">{title}</h1>
    <p className="max-w-[34em] text-ink-2 text-lead">{lead}</p>
  </div>
);
