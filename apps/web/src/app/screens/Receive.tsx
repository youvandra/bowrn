import { renderSVG } from "uqr";
import { FullAddress } from "../../ui/Address.tsx";
import { Button } from "../../ui/Button.tsx";
import { useCopy } from "../../ui/copy.ts";
import { Panel } from "../../ui/Panel.tsx";
import { RowLink, Rows } from "../../ui/Row.tsx";
import { Page } from "../Frame.tsx";

const qrOf = (text: string) =>
  `data:image/svg+xml,${encodeURIComponent(renderSVG(text, { border: 0, blackColor: "#10291f", whiteColor: "transparent" }))}`;

export function ReceiveScreen({ address }: { address: string }) {
  const { result, copy } = useCopy(address);
  return (
    <Page title="Receive USDC" back="/app">
      <p className="mb-6 text-ink-2">Accepts USDC on the Stellar network. No memo needed.</p>
      <Panel className="grid gap-5">
        <img src={qrOf(address)} alt="QR code of the address" className="mx-auto mt-2 w-48" />
        <FullAddress address={address} />
        <Button onClick={copy}>{result === "copied" ? "Address Copied" : "Copy Address"}</Button>
      </Panel>
      <p role="status" className="mt-2 min-h-5 text-center text-note text-ink-2">
        {result === "copied" && "Compare every group after you paste it."}
        {result === "blocked" && "Copying is blocked here. Select the address above."}
      </p>
      <Rows className="mt-3">
        <RowLink to="exchange">Deposit from an Exchange</RowLink>
      </Rows>
    </Page>
  );
}
