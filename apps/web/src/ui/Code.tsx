import { useCopy } from "./copy.ts";

/** Code to take along, exactly as it is shown. */
export function Code({ code }: { code: string }) {
  const { result, copy } = useCopy(code);
  return (
    <div className="on-forest relative flex flex-col rounded-control bg-ink text-canvas">
      <button
        type="button"
        onClick={copy}
        className="mt-1 mr-2 min-h-9 self-end md:absolute md:top-2 md:right-2 md:m-0 rounded-control bg-ink px-3 text-note text-on-forest-2 hover:text-canvas"
      >
        {result === "copied" ? "Copied" : result === "blocked" ? "Blocked" : "Copy"}
      </button>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: long lines scroll, also with the keyboard */}
      <pre tabIndex={0} className="overflow-x-auto p-5 max-md:pt-1 md:pr-24 font-mono text-note leading-6">
        {code}
      </pre>
    </div>
  );
}
