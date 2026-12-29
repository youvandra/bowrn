import { ArrowRight } from "lucide-react";
import hero from "../assets/hero.webp";
import heroPhone from "../assets/hero-phone.webp";
import { SiteHeader } from "../site/Site.tsx";
import { ButtonLink } from "../ui/Button.tsx";

/**
 * The words stand on the wall above the letterboxes, so the height follows from where the boxes start: 103% of the width
 * above the bottom on a phone, 32.2% on a wide screen, and halfway up in between, where the picture is as high as the page.
 */
const HEIGHT =
  "min-h-[max(100svh,54rem)] max-[520px]:min-h-[max(100svh,27.5rem+103vw)] md:min-h-[max(clamp(44rem,62.5vw,68rem),27rem+32.2vw)]";
/** On a phone the picture keeps its shape, and its top fades into the wall. */
const PICTURE =
  "absolute inset-x-0 bottom-0 -z-10 h-full w-full object-cover object-[80%_100%] max-[520px]:h-auto max-[520px]:mask-[linear-gradient(transparent,black_20%)] md:object-bottom";

export const Hero = () => (
  <header className={`relative isolate flex flex-col overflow-hidden bg-wall ${HEIGHT}`}>
    <picture>
      <source media="(max-width: 519px)" srcSet={heroPhone} width={860} height={1720} />
      <img
        src={hero}
        alt="A wall of locked green letterboxes. One has its yellow door open, with a coin inside."
        width={2160}
        height={1350}
        fetchPriority="high"
        className={`${PICTURE} settle`}
      />
    </picture>
    <SiteHeader />
    <div className="page grid items-end gap-x-16 gap-y-5 pt-4 md:grid-cols-[1.5fr_1fr] md:pt-[5vw]">
      <h1 className="arrive text-h1">The USDC wallet that’s born open.</h1>
      <div className="arrive grid justify-items-start gap-5 [animation-delay:90ms] md:gap-6">
        <p className="max-w-[25em] md:text-lead">
          A new Stellar address refuses USDC until it holds 1.5&nbsp;XLM. A bowrn address accepts it from the
          first minute.
        </p>
        <ButtonLink to="/app">
          Try It
          <ArrowRight aria-hidden />
        </ButtonLink>
      </div>
    </div>
  </header>
);
