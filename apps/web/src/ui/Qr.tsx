import { renderSVG } from "uqr";

const pictureOf = (text: string) =>
  `data:image/svg+xml,${encodeURIComponent(renderSVG(text, { border: 0, blackColor: "#10291f", whiteColor: "transparent" }))}`;

export const Qr = ({ text, alt }: { text: string; alt: string }) => (
  <img src={pictureOf(text)} alt={alt} className="mx-auto mt-2 w-48" />
);
