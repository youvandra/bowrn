import { House } from "lucide-react";
import { ButtonLink } from "../ui/Button.tsx";
import { Letterbox } from "../ui/letterbox/Letterbox.tsx";
import { Site } from "./Site.tsx";

export const NotFoundPage = () => (
  <Site title="Not found">
    <div className="grid items-center gap-x-16 gap-y-8 md:grid-cols-2">
      <div className="grid justify-items-start gap-6">
        <h1 className="text-h2">Nothing lives at this address.</h1>
        <ButtonLink to="/">
          <House aria-hidden />
          Home
        </ButtonLink>
      </div>
      <Letterbox
        pose="closed"
        tone="paper"
        className="aspect-[5/4] w-full rounded-card border border-line bg-surface"
      />
    </div>
  </Site>
);
