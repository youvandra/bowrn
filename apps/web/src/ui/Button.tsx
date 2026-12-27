import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { Link, type LinkProps } from "react-router";
import { toast } from "./toast.ts";

const LOOKS = {
  solid: "bg-ink text-canvas hover:bg-forest",
  quiet: "bg-sunken text-ink hover:bg-line",
  /** On a panel, where quiet has the colour of the panel itself. */
  outline: "text-ink inset-ring inset-ring-ink/25 hover:bg-line",
  danger: "bg-danger text-canvas hover:bg-ink",
  amber: "bg-amber text-ink hover:bg-amber/80",
  off: "text-ink-2 inset-ring inset-ring-line in-[.on-forest]:text-on-forest-2 in-[.on-forest]:inset-ring-on-forest-2/50",
} as const;
const SIZES = { regular: "min-h-13 px-6", small: "min-h-11 px-4.5" } as const;

interface Look {
  look?: keyof typeof LOOKS;
  size?: keyof typeof SIZES;
}

const classOf = ({ look = "solid", size = "regular" }: Look) =>
  `inline-flex items-center justify-center gap-2 rounded-control text-center font-medium transition-[background-color,color,scale] duration-150 active:scale-97 disabled:scale-100 disabled:bg-transparent disabled:text-ink-2 disabled:inset-ring disabled:inset-ring-line [&_svg]:size-5 [&_svg]:shrink-0 ${LOOKS[look]} ${SIZES[size]}`;

/** Why something cannot be done yet. */
export interface Block {
  icon: LucideIcon;
  /** Takes the place of the button's own words. */
  label: string;
  title: string;
  text?: string | undefined;
}

type ButtonProps = Look & ButtonHTMLAttributes<HTMLButtonElement> & { block?: Block | undefined };

/** While it is blocked it looks switched off, and pressing it says why. */
export function Button({ look, size, block, ...props }: ButtonProps) {
  if (block) {
    const { icon: Icon, label, title, text } = block;
    return (
      <button
        type="button"
        aria-disabled
        onClick={() => toast.show({ tone: "info", icon: Icon, title, text })}
        className={classOf({ look: "off", ...(size && { size }) })}
      >
        <Icon aria-hidden />
        {label}
      </button>
    );
  }
  return (
    <button type="button" {...props} className={classOf({ ...(look && { look }), ...(size && { size }) })} />
  );
}

export const ButtonLink = ({ look, size, ...props }: Look & LinkProps) => (
  <Link {...props} className={classOf({ ...(look && { look }), ...(size && { size }) })} />
);
