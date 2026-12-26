import { Box } from "../ui/Box.tsx";
import { ButtonLink } from "../ui/Button.tsx";
import { Logo } from "../ui/Logo.tsx";

export const NotFoundPage = () => (
  <main className="page grid min-h-dvh grid-cols-[minmax(0,1fr)] content-center gap-6 py-12">
    <Logo />
    <Box state="closed" className="aspect-[5/4] w-full max-w-sm rounded-card" />
    <h1 className="text-h2">Nothing lives at this address.</h1>
    <div>
      <ButtonLink to="/">Go Home</ButtonLink>
    </div>
  </main>
);
