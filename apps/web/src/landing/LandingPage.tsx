import { Hero } from "./Hero.tsx";
import { Price } from "./Price.tsx";
import { Story } from "./Story.tsx";
import { Agents, Closing, Exchange, Questions } from "./sections.tsx";

export const LandingPage = () => (
  <>
    <a href="#main" className="sr-only focus:not-sr-only">
      Skip to Content
    </a>
    <Hero />
    <main id="main">
      <Story />
      <Price />
      <Exchange />
      <Agents />
      <Questions />
    </main>
    <Closing />
  </>
);
