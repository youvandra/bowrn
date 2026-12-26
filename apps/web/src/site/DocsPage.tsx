import guide from "virtual:guide";
import { FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { Answers, FIRST_QUESTIONS, HELP } from "../ui/Answers.tsx";
import { ButtonLink } from "../ui/Button.tsx";
import { CopyButton } from "../ui/CopyButton.tsx";
import { config } from "../wallet/config.ts";
import { LiveProgram } from "./LiveProgram.tsx";
import { Site } from "./Site.tsx";

const SIZE = `${Math.round(new Blob([guide.source]).size / 1024)} KB`;

/** Everything about bowrn on one page: a prompt for an agent, the program running, and help for people. */
export const DocsPage = () => {
  useHash();
  return (
    <Site title="Docs">
      <div className="mb-8 grid items-end gap-x-16 gap-y-6 md:mb-12 md:grid-cols-[1.5fr_1fr]">
        <h1 className="text-h1">The docs are one prompt.</h1>
        <div className="grid justify-items-start gap-6">
          <p className="text-ink-2 text-lead">
            Paste it into your agent. It holds every step, function and error.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <CopyButton text={guide.source}>Copy Prompt</CopyButton>
            <ButtonLink to={guide.path} reloadDocument look="quiet">
              <FileText aria-hidden />
              bowrn.md
            </ButtonLink>
          </div>
        </div>
      </div>
      <PromptFile />
      {config.isTestnet && (
        <section className="mt-20 md:mt-28">
          <h2 className="mb-8 text-h2">Watch it run.</h2>
          <LiveProgram />
        </section>
      )}
      <section
        id="help"
        className="mt-20 grid scroll-mt-8 gap-x-20 gap-y-8 md:mt-28 md:grid-cols-[1fr_1.4fr]"
      >
        <h2 className="text-h2">Help</h2>
        <Answers items={[...HELP, ...FIRST_QUESTIONS]} />
      </section>
    </Site>
  );
};

/** The file as it is copied. Its headings lead to their place in it. */
function PromptFile() {
  const text = useRef<HTMLPreElement>(null);
  const [shown, setShown] = useState(0);
  const partAt = (index: number) => text.current?.children[index] as HTMLElement | undefined;
  const follow = () => {
    const top = (text.current?.scrollTop ?? 0) + 40;
    setShown(guide.parts.findLastIndex((_, index) => (partAt(index)?.offsetTop ?? 0) <= top));
  };
  return (
    <div className="on-forest grid overflow-hidden rounded-card bg-ink text-canvas md:grid-cols-[14rem_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col border-on-forest-2/20 max-md:border-b md:border-r">
        <p className="flex items-center gap-2.5 px-5 pt-5 pb-3 font-mono text-note md:px-6 md:pt-6">
          <FileText className="size-4 text-amber" aria-hidden />
          bowrn.md
          <span className="ml-auto text-on-forest-2">{SIZE}</span>
        </p>
        <nav aria-label="Parts of the file" className="flex overflow-x-auto px-2 pb-3 md:grid md:px-3">
          {guide.parts.map(({ title }, index) => (
            <button
              key={title}
              type="button"
              aria-current={index === shown ? "true" : undefined}
              onClick={() => text.current?.scrollTo({ top: (partAt(index)?.offsetTop ?? 0) - 24 })}
              className="min-h-10 shrink-0 rounded-control px-3 text-left text-note text-on-forest-2 hover:text-canvas aria-[current]:bg-forest aria-[current]:text-canvas"
            >
              {title}
            </button>
          ))}
        </nav>
      </div>
      <pre
        ref={text}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a long text scrolls, also with the keyboard
        tabIndex={0}
        onScroll={follow}
        className="relative h-[30rem] overflow-y-auto whitespace-pre-wrap break-words p-5 font-mono text-note leading-6 md:h-[34rem] md:p-8"
      >
        {guide.parts.map(({ title, text }) => (
          <span key={title} className="block">
            {text.split("\n").map((line, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines of a text that never changes
              <span key={index} className={/^#+ /.test(line) ? "text-amber" : undefined}>
                {line}
                {"\n"}
              </span>
            ))}
          </span>
        ))}
      </pre>
    </div>
  );
}

/** A link to a part of the page also works when the page arrives after its address. */
function useHash() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
}
