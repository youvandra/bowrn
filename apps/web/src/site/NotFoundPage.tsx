import { Box } from "../ui/Box.tsx";
import { ButtonLink } from "../ui/Button.tsx";
import { Site } from "./Site.tsx";

export const NotFoundPage = () => (
  <Site title="Not found">
    <div className="grid items-center gap-x-16 gap-y-8 md:grid-cols-2">
      <div className="grid justify-items-start gap-6">
        <h1 className="text-h2">Nothing lives at this address.</h1>
        <ButtonLink to="/">Go Home</ButtonLink>
      </div>
      <Box state="closed" className="aspect-[5/4] w-full rounded-card" />
    </div>
  </Site>
);
