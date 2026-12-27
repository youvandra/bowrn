import type { AddressStatus } from "@bowrn/sdk";
import { type PointerEvent, useId, useMemo, useState } from "react";
import { useSprings } from "../useSprings.ts";
import { box, coin, coinPlace, door, neighbours } from "./shapes.ts";

/** What the letterbox is doing: the state of an address, or a moment on the way to one. */
export type Pose = AddressStatus["state"] | "refused" | "loading" | "signing" | "opening" | "checking";

interface Position {
  /** How far the door is open, in degrees. */
  door: number;
  coin?: "inside" | "refused";
  alt: string;
}

const POSES: Record<Pose, Position> = {
  closed: { door: 0, alt: "A letterbox with its door shut." },
  refused: { door: 0, coin: "refused", alt: "A coin that bounced off the shut door of a letterbox." },
  loading: { door: 0, alt: "A letterbox with its door still shut." },
  signing: { door: 9, alt: "A letterbox with its door unlocked." },
  opening: { door: 38, alt: "A letterbox with its door opening." },
  checking: { door: 72, alt: "A letterbox with its door almost open." },
  waiting: { door: 98, alt: "A letterbox with its door open. Nothing is inside yet." },
  active: { door: 98, coin: "inside", alt: "A letterbox with its door open and a coin inside." },
  frozen: { door: 16, alt: "A letterbox with its door almost shut." },
};
const BUSY: Pose[] = ["loading", "signing", "opening", "checking"];

const SPRINGS = {
  door: { pull: 42, damping: 0.72 },
  arrived: { pull: 26, damping: 1 },
  refused: { pull: 16, damping: 1 },
  yaw: { pull: 60, damping: 1 },
  pitch: { pull: 60, damping: 1 },
};
const YAW = -0.26;
/** The picture moves aside for an open door. */
const ROOM_FOR_DOOR = 30;
const PITCH = -0.2;

const TONES = {
  paper: "text-ink [--ground:var(--color-canvas)]",
  forest: "text-on-forest [--ground:var(--color-forest)]",
} as const;

interface LetterboxProps {
  pose: Pose;
  tone: keyof typeof TONES;
  className?: string;
}

/** The letterbox of the address, drawn with lines. Its door and its coin move to wherever the address is now. */
export function Letterbox({ pose, tone, className = "" }: LetterboxProps) {
  const hole = useId();
  const [look, setLook] = useState({ yaw: YAW, pitch: PITCH });
  const { door: degrees, coin: place, alt } = POSES[pose];
  const { yaw, pitch, ...now } = useSprings(
    {
      door: degrees,
      arrived: place === "inside" ? 1 : 0,
      refused: place === "refused" ? 2 : 0,
      ...look,
    },
    SPRINGS,
  );
  const wall = useMemo(() => ({ others: neighbours({ yaw, pitch }), ...box({ yaw, pitch }) }), [yaw, pitch]);
  const faces = door(Math.max(now.door, 0), { yaw, pitch });
  const isShut = now.door < 1;
  const money = coin(coinPlace(now.arrived, now.refused), { yaw, pitch });
  const hasMoney = now.arrived > 0.02 || now.refused > 0.02;

  const follow = ({ currentTarget, clientX, clientY, pointerType }: PointerEvent) => {
    if (pointerType !== "mouse") return;
    const { left, top, width, height } = currentTarget.getBoundingClientRect();
    setLook({
      yaw: YAW + ((clientX - left) / width - 0.5) * 0.3,
      pitch: PITCH + ((clientY - top) / height - 0.5) * 0.2,
    });
  };

  const theCoin = hasMoney && (
    <g className="fill-coin stroke-ink">
      <path d={money.back} />
      <path d={money.face} />
      <g className="fill-none stroke-canvas">
        <path d={money.ring} strokeWidth={1.25} />
        <path d={money.sign} strokeWidth={3} />
      </g>
    </g>
  );

  return (
    <div className={`overflow-hidden ${TONES[tone]} ${className}`}>
      <svg
        // The part that always has to be seen. The wall around it fills whatever room is left.
        viewBox="30 75 340 250"
        role="img"
        aria-label={alt}
        onPointerMove={follow}
        onPointerLeave={() => setLook({ yaw: YAW, pitch: PITCH })}
        className="size-full overflow-visible"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g transform={`translate(${(ROOM_FOR_DOOR * now.door) / POSES.active.door} 0)`}>
          <path d={wall.others} strokeWidth={1} opacity={0.32} />
          <path d={wall.rim} fill="var(--ground)" />
          <clipPath id={hole}>
            <path d={wall.hole} />
          </clipPath>
          {!isShut && (
            <g clipPath={`url(#${hole})`} className="stroke-ink">
              <path d={wall.hole} className="fill-wall" />
              <path d={wall.back} className="fill-canvas" strokeWidth={1.25} />
              <path d={wall.corners} strokeWidth={1.25} />
              {money.isInside && theCoin}
            </g>
          )}
          <path d={wall.hole} />
          {/* Runs around the frame, so an open door hides the part behind it. */}
          {BUSY.includes(pose) && <path d={wall.rim} pathLength={100} className="busy-line stroke-amber" />}
          <g
            className={`transition-[fill,stroke] duration-300 ${isShut ? "fill-(--ground) stroke-current" : "fill-amber stroke-ink"}`}
          >
            {faces.map(({ face, details }, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a face has no name, and its place says when it is drawn
              <g key={index}>
                <path d={face} />
                <path d={details} strokeWidth={1.5} />
              </g>
            ))}
          </g>
          {!money.isInside && theCoin}
        </g>
      </svg>
    </div>
  );
}
