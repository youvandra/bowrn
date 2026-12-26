import { useState } from "react";
import { renderSVG } from "uqr";
import { FullAddress } from "../../ui/Address.tsx";
import { Button } from "../../ui/Button.tsx";
import { Page } from "../Shell.tsx";

const qrOf = (text: string) =>
  `data:image/svg+xml,${encodeURIComponent(renderSVG(text, { border: 0, blackColor: "#10291f", whiteColor: "transparent" }))}`;

export function ReceiveScreen({ address }: { address: string }) {
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const copy = () =>
    navigator.clipboard.writeText(address).then(
      () => setCopied("yes"),
      () => setCopied("failed"),
    );
  return (
    <Page
      title="Receive USDC"
      back="/app"
      foot={
        <>
          <Button onClick={copy}>{copied === "yes" ? "Address Copied" : "Copy Address"}</Button>
          <p role="status" className="min-h-5 text-center text-note text-ink-2">
            {copied === "yes" && "Compare every group after you paste it."}
            {copied === "failed" && "Copying is blocked here. Select the address above."}
          </p>
        </>
      }
    >
      <img src={qrOf(address)} alt="QR code of the address" className="mx-auto mb-7 w-52" />
      <div className="rounded-control bg-sunken p-4">
        <FullAddress address={address} />
      </div>
      <p className="mt-4 text-ink-2">Accepts USDC on the Stellar network. No memo needed.</p>
    </Page>
  );
}
