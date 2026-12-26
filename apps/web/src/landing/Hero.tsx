import hero from "../assets/hero.webp";
import heroPhone from "../assets/hero-phone.webp";
import { SiteHeader } from "../site/Site.tsx";
import { ButtonLink } from "../ui/Button.tsx";

export const Hero = () => (
  <header className="relative isolate flex min-h-[min(56.25rem,100svh)] flex-col overflow-hidden bg-wall max-md:min-h-[max(100svh,46rem)] md:min-h-[clamp(44rem,62.5vw,68rem)]">
    <picture>
      <source media="(max-width: 767px)" srcSet={heroPhone} />
      <img
        src={hero}
        alt="A wall of locked green letterboxes. One has its yellow door open, with a coin inside."
        width={2160}
        height={1350}
        fetchPriority="high"
        className="absolute inset-0 -z-10 size-full object-cover object-bottom"
      />
    </picture>
    <SiteHeader />
    <div className="page grid items-end gap-x-16 gap-y-5 pt-4 md:grid-cols-[1.5fr_1fr] md:pt-[5vw]">
      <h1 className="text-h1">The USDC wallet that’s born open.</h1>
      <div className="grid justify-items-start gap-5 md:gap-6">
        <p className="max-w-[25em] md:text-lead">
          A new Stellar address refuses USDC until it holds 1.5&nbsp;XLM. A bowrn address accepts it from the
          first minute.
        </p>
        <ButtonLink to="/app">Try It on Testnet</ButtonLink>
      </div>
    </div>
  </header>
);
