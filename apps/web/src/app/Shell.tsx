import type { ReactNode } from "react";
import { Link, NavLink } from "react-router";
import { Logo } from "../ui/Logo.tsx";

const SECTIONS = [
  ["/app", "Home"],
  ["/app/activity", "Activity"],
  ["/app/settings", "Settings"],
] as const;

const Sections = ({ className }: { className: string }) => (
  <nav aria-label="Wallet" className={className}>
    {SECTIONS.map(([to, name]) => (
      <NavLink
        key={to}
        to={to}
        end
        className="grid min-h-11 items-center rounded-control px-4 font-medium text-ink-2 hover:text-ink aria-[current=page]:bg-sunken aria-[current=page]:text-ink"
      >
        {name}
      </NavLink>
    ))}
  </nav>
);

/** The frame of the wallet: sections below on a phone, beside the page on a wide screen. */
export const Shell = ({ children, isWide = false }: { children: ReactNode; isWide?: boolean }) => (
  <div className="min-h-dvh md:grid md:grid-cols-[17rem_1fr]">
    <aside className="sticky top-0 hidden h-dvh content-start gap-8 border-line border-r p-6 md:grid">
      <Logo />
      <Sections className="grid gap-1" />
    </aside>
    <main
      className={`mx-auto flex min-h-[calc(100dvh-4.5rem)] w-full max-w-[30rem] flex-col md:min-h-dvh md:py-10 ${isWide ? "lg:max-w-[66rem] lg:justify-center lg:px-12" : ""}`}
    >
      {children}
    </main>
    <Sections className="sticky bottom-0 grid h-18 grid-cols-3 items-center gap-1 border-line border-t bg-canvas px-3 text-center text-note md:hidden" />
  </div>
);

/** A page inside the wallet with a way back. Without sections, because it asks for one thing. */
export const Page = ({
  title,
  back,
  children,
  foot,
}: {
  title: string;
  back?: string;
  children: ReactNode;
  foot?: ReactNode;
}) => (
  <div className="flex min-h-full flex-1 flex-col px-5 pt-3 pb-6">
    {back !== undefined && (
      <Link
        to={back}
        className="grid min-h-11 items-center self-start pr-4 font-medium text-ink-2 hover:text-ink"
      >
        Back
      </Link>
    )}
    <h1 className="mt-3 mb-6 text-title">{title}</h1>
    {children}
    {foot && <div className="mt-auto grid gap-2.5 pt-8">{foot}</div>}
  </div>
);

/** One question at a time, with nothing else to press. */
export const Focused = ({ children }: { children: ReactNode }) => (
  <main className="mx-auto flex min-h-dvh w-full max-w-[30rem] flex-col md:min-h-[46rem] md:py-10">
    {children}
  </main>
);
