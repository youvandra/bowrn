import type { AddressStatus } from "@bowrn/sdk";
import active from "../assets/box-active.webp";
import closed from "../assets/box-closed.webp";
import paused from "../assets/box-paused.webp";
import waiting from "../assets/box-waiting.webp";

export type BoxState = AddressStatus["state"];

const PICTURES: Record<BoxState, { src: string; alt: string }> = {
  waiting: { src: waiting, alt: "A letterbox with its door open. Nothing is inside yet." },
  active: { src: active, alt: "A letterbox with its door open and a coin inside." },
  frozen: { src: paused, alt: "A letterbox with its door almost shut." },
  closed: { src: closed, alt: "A letterbox with its door shut." },
};

/** The letterbox shows what an address is doing. The box is in the middle, so any crop keeps it. */
export const Box = ({
  state,
  className,
  isLazy = false,
}: {
  state: BoxState;
  className: string;
  isLazy?: boolean;
}) => (
  <img
    src={PICTURES[state].src}
    alt={PICTURES[state].alt}
    width={1200}
    height={1600}
    loading={isLazy ? "lazy" : "eager"}
    className={`object-cover ${className}`}
  />
);
