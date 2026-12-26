import type { ButtonHTMLAttributes } from "react";
import { Link, type LinkProps } from "react-router";

const LOOKS = {
  solid: "bg-ink text-canvas hover:bg-forest",
  quiet: "bg-sunken text-ink hover:bg-line",
  danger: "bg-danger text-canvas hover:bg-ink",
  amber: "bg-amber text-ink hover:bg-canvas",
} as const;
const SIZES = { regular: "min-h-13 px-6", small: "min-h-11 px-5" } as const;

interface Look {
  look?: keyof typeof LOOKS;
  size?: keyof typeof SIZES;
}

const classOf = ({ look = "solid", size = "regular" }: Look) =>
  `inline-flex items-center justify-center rounded-control text-center font-medium transition-colors duration-150 disabled:bg-transparent disabled:text-ink-2 disabled:inset-ring disabled:inset-ring-line ${LOOKS[look]} ${SIZES[size]}`;

export const Button = ({ look, size, ...props }: Look & ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" {...props} className={classOf({ ...(look && { look }), ...(size && { size }) })} />
);

export const ButtonLink = ({ look, size, ...props }: Look & LinkProps) => (
  <Link {...props} className={classOf({ ...(look && { look }), ...(size && { size }) })} />
);
