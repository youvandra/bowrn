import { Check, ChevronLeft, Copy, House, ReceiptText, Settings } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { Box, type BoxState } from "../ui/Box.tsx";
import { useCopy } from "../ui/copy.ts";
import { Logo } from "../ui/Logo.tsx";
import { shortAddress } from "./text.ts";

const SECTIONS = [
  ["/app", "Home", House],
  ["/app/activity", "Activity", ReceiptText],
  ["/app/settings", "Settings", Settings],
] as const;

interface FrameProps {
  /** What the letterbox shows. Undefined while nothing is known yet. */
  box: BoxState | undefined;
  /** The address, once it exists. Then there are sections to move between. */
  address?: string | undefined;
  /** On a phone the letterbox takes room, so only pages about the address itself show it. */
  hasBoxOnPhone?: boolean;
  /** What stands beside the logo while there are no sections. */
  aside?: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
}

/**
 * The one layout of the wallet. The letterbox stays beside every page, and the page beside it always
 * starts at the same place. On a phone the letterbox is on top, and the sections are at the bottom.
 */
export function Frame({ box, address, hasBoxOnPhone = false, aside, banner, children }: FrameProps) {
  const { pathname } = useLocation();
  const isSection = SECTIONS.some(([to]) => to === pathname);
  return (
    <div className="flex min-h-dvh flex-col md:grid md:grid-cols-[2fr_3fr]">
      <aside
        aria-label="Letterbox"
        className={`relative overflow-hidden bg-forest md:sticky md:top-0 md:block md:h-dvh ${hasBoxOnPhone ? "h-[32dvh] min-h-52" : "hidden"}`}
      >
        <Door state={box} />
        {address && <Plate key={address} address={address} canCopy={box === "waiting" || box === "active"} />}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {banner}
        <div className="mx-auto flex w-full max-w-[32rem] flex-1 flex-col px-5 md:px-8">
          <header
            className={`h-16 items-center justify-between md:flex md:h-20 ${address ? "hidden" : "flex"}`}
          >
            <Logo />
            {address ? <Sections className="flex" /> : aside}
          </header>
          <main className="flex flex-1 flex-col">{children}</main>
        </div>
        {address && isSection && (
          <Sections
            isBar
            className="sticky bottom-0 grid grid-cols-3 border-line border-t bg-canvas pb-[env(safe-area-inset-bottom)] md:hidden"
          />
        )}
      </div>
    </div>
  );
}

const Sections = ({ className, isBar = false }: { className: string; isBar?: boolean }) => (
  <nav aria-label="Wallet" className={className}>
    {SECTIONS.map(([to, name, Icon]) => (
      <NavLink
        key={to}
        to={to}
        end
        className={`text-note text-ink-2 hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink ${isBar ? "grid h-16 place-content-center justify-items-center gap-1" : "grid h-11 items-center px-3 last:-mr-3"}`}
      >
        {isBar && <Icon className="size-5" aria-hidden />}
        {name}
      </NavLink>
    ))}
  </nav>
);

/** The door opens in front of the picture it had before, so a change of state is seen as one. */
function Door({ state }: { state: BoxState | undefined }) {
  const [shown, setShown] = useState({ now: state, before: undefined as BoxState | undefined });
  if (state !== shown.now) setShown({ now: state, before: shown.now });
  const place = "absolute inset-0 size-full object-[35%_50%]";
  return (
    <>
      {shown.before && (
        <div aria-hidden>
          <Box state={shown.before} className={place} />
        </div>
      )}
      {shown.now && <Box key={shown.now} state={shown.now} className={`${place} appear`} />}
    </>
  );
}

const PLATE =
  "absolute right-5 bottom-4 flex min-h-11 items-center gap-2.5 rounded-plate bg-surface px-3.5 font-mono shadow-plate md:right-auto md:bottom-8 md:left-8";

/** The name on the letterbox. The full address is one press away while it accepts USDC. */
function Plate({ address, canCopy }: { address: string; canCopy: boolean }) {
  const { result, copy } = useCopy(address);
  if (!canCopy) return <p className={PLATE}>{shortAddress(address)}</p>;
  const Icon = result === "copied" ? Check : Copy;
  return (
    <button type="button" onClick={copy} className={`${PLATE} hover:text-green`}>
      <span className="sr-only">Copy your address, </span>
      {shortAddress(address)}
      <Icon className="size-4" aria-hidden />
      <span role="status" className="font-sans text-note empty:hidden">
        {result === "copied" && "Copied"}
        {result === "blocked" && "Copying is blocked"}
      </span>
    </button>
  );
}

interface PageProps {
  title: ReactNode;
  back?: string | undefined;
  children: ReactNode;
  /** What to press. At the bottom of a phone, and right after the page elsewhere. */
  foot?: ReactNode;
}

/** A page: its title, its content, and at the end what to press. */
export const Page = ({ title, back, children, foot }: PageProps) => (
  <div className="flex flex-1 flex-col pt-4 pb-6 md:flex-none md:pt-8 md:pb-12">
    <div className="mb-6 flex min-h-11 items-center gap-1">
      {back !== undefined && (
        <Link
          to={back}
          aria-label="Back"
          className="-ml-3 grid size-11 shrink-0 place-items-center rounded-control hover:bg-sunken"
        >
          <ChevronLeft aria-hidden />
        </Link>
      )}
      <h1 className="text-title">{title}</h1>
    </div>
    {children}
    {foot && <div className="mt-auto grid gap-2.5 pt-8 md:mt-0">{foot}</div>}
  </div>
);
