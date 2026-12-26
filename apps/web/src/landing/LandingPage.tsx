import { Hero } from "./Hero.tsx";
import { Closing, Developers, Exchange, HowItWorks, Price, Problem, Questions } from "./sections.tsx";

export const LandingPage = () => (
  <>
    <a href="#main" className="sr-only focus:not-sr-only">
      Skip to Content
    </a>
    <Hero />
    <main id="main">
      <Problem />
      <HowItWorks />
      <Price />
      <Exchange />
      <Developers />
      <Questions />
    </main>
    <Closing />
  </>
);
