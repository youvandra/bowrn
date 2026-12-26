import { Answers } from "../ui/Answers.tsx";
import { ButtonLink } from "../ui/Button.tsx";
import { Logo } from "../ui/Logo.tsx";

export const HelpPage = () => (
  <main className="page grid max-w-[44rem] gap-8 py-8 md:py-12">
    <Logo />
    <h1 className="text-h2">Help</h1>
    <Answers />
    <div>
      <ButtonLink to="/app">Open the App</ButtonLink>
    </div>
  </main>
);
