import { ArrowUpRight, Check, LockOpen, type LucideIcon, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Days } from "../ui/Days.tsx";
import { Letterbox, type Pose } from "../ui/letterbox/Letterbox.tsx";

const EXPLORER = "https://stellar.expert/explorer/testnet/tx/";

interface Chapter {
  pose: Pose;
  title: string;
  text: string;
  /** A transaction on the testnet where this happened. */
  hash?: string;
  note: ReactNode;
}

const Note = ({ icon: Icon, children }: { icon: LucideIcon; children: string }) => (
  <>
    <Icon className="size-5" aria-hidden />
    {children}
  </>
);

const CHAPTERS: Chapter[] = [
  {
    pose: "refused",
    title: "Every Stellar address is born closed.",
    text: "It refuses USDC until it holds 1.5 XLM.",
    note: <Note icon={X}>Refused</Note>,
  },
  {
    pose: "waiting",
    title: "The Opening",
    text: "bowrn covers the 1.5 XLM reserve. You hold no XLM and buy none.",
    hash: "895793375e90a1b7bae7be9d2625b6c52c16482bb1af36c8e0d416fbcea2241f",
    note: <Note icon={LockOpen}>1.5 XLM from bowrn</Note>,
  },
  {
    pose: "active",
    title: "The First Deposit",
    text: "Its first 0.25 USDC pays the opening fee and brings you 1.6 XLM. The address is yours for good.",
    hash: "ad95fc079cd2c546ebae236aef52a1f8b75d1ab676b7769de536b7c64509c9cf",
    note: <Note icon={Check}>1.6 XLM of your own</Note>,
  },
  {
    pose: "closed",
    title: "The Return",
    text: "No deposit in 30 days? The address closes and the reserve returns to bowrn. You owe nothing.",
    hash: "a59786e00b03b40c78059e17ffd8ab2e83c7b8b74c08bd66377cddb2a3aae562",
    note: <LastDays />,
  },
];

/** The days run out in front of you. */
function LastDays() {
  const [left, setLeft] = useState(30);
  useEffect(() => {
    const timer = setTimeout(() => setLeft(0), 100);
    return () => clearTimeout(timer);
  }, []);
  return (
    <>
      <Days left={left} className="w-44" />
      30 days
    </>
  );
}

/** How far down the window a chapter begins. On a phone the picture takes the upper half. */
const LINES = { phone: 74, wide: 58 };

/** The chapter that is being read: the last one that came up over the line. */
function useChapter() {
  const list = useRef<HTMLOListElement>(null);
  const [chapter, setChapter] = useState(-1);
  useEffect(() => {
    const items = [...(list.current?.children ?? [])];
    const line = matchMedia("(min-width: 48rem)").matches ? LINES.wide : LINES.phone;
    const begun = new Set<Element>();
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const { target, isIntersecting } of entries) begun[isIntersecting ? "add" : "delete"](target);
        setChapter(begun.size - 1);
      },
      // Everything above the line counts, however fast it went by.
      { rootMargin: `100000px 0px ${line - 100}% 0px` },
    );
    for (const item of items) watcher.observe(item);
    return () => watcher.disconnect();
  }, []);
  return { list, chapter };
}

/** What happens to an address, told by one letterbox that changes while you read. */
export function Story() {
  const { list, chapter } = useChapter();
  const now = CHAPTERS[chapter];
  return (
    <section
      id="how"
      className="page grid gap-x-20 pt-[clamp(3rem,2rem+5vw,7rem)] pb-[clamp(3rem,2rem+5vw,7rem)] md:grid-cols-[1.15fr_1fr]"
    >
      <div className="sticky top-0 z-10 self-start bg-canvas pt-3 max-md:-mx-5 max-md:px-5 max-md:pb-4 md:top-[14svh] md:pt-0">
        <div className="relative overflow-hidden rounded-card border border-line bg-surface">
          <Letterbox
            pose={now?.pose ?? "closed"}
            tone="paper"
            className="block h-[44svh] w-full md:h-[72svh]"
          />
          {now && (
            <p
              key={now.title}
              className="appear absolute bottom-4 left-4 flex min-h-11 items-center gap-2.5 rounded-control bg-ink px-4 font-medium text-canvas md:bottom-6 md:left-6"
            >
              {now.note}
            </p>
          )}
        </div>
      </div>
      <ol ref={list}>
        {CHAPTERS.map(({ title, text, hash }, index) => {
          const Title = index === 0 ? "h2" : "h3";
          return (
            <li
              key={title}
              className="grid min-h-[46svh] content-center justify-items-start gap-4 py-6 md:min-h-[62svh]"
            >
              <Title className="text-h2">{title}</Title>
              <p className="max-w-[25em] text-ink-2 text-lead">{text}</p>
              {hash && (
                <a
                  href={EXPLORER + hash}
                  target="_blank"
                  rel="noreferrer"
                  className="group inline-flex items-center gap-1.5 py-2 font-medium hover:text-green"
                >
                  See It on Stellar
                  <ArrowUpRight
                    className="size-5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-label="opens a new tab"
                  />
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
