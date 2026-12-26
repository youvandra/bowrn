import { Blocks, Building2, Eye, StickyNote, Waypoints } from "lucide-react";
import { useState } from "react";
import { renderSVG } from "uqr";
import { FullAddress } from "../../ui/Address.tsx";
import { CopyButton } from "../../ui/CopyButton.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Panel } from "../../ui/Panel.tsx";
import { RowLink, Rows } from "../../ui/Row.tsx";
import { Page } from "../Frame.tsx";

const qrOf = (text: string) =>
  `data:image/svg+xml,${encodeURIComponent(renderSVG(text, { border: 0, blackColor: "#10291f", whiteColor: "transparent" }))}`;

interface ReceiveProps {
  address: string;
  network: string;
  hasBridge: boolean;
}

export function ReceiveScreen({ address, network, hasBridge }: ReceiveProps) {
  const [isCopied, setCopied] = useState(false);
  return (
    <Page title="Receive USDC" back="/app">
      <Panel className="grid gap-5">
        <img src={qrOf(address)} alt="QR code of the address" className="mx-auto mt-2 w-48" />
        <FullAddress address={address} />
        <CopyButton text={address} onCopied={() => setCopied(true)}>
          Copy
        </CopyButton>
        {isCopied && (
          <p role="status" className="appear flex items-center justify-center gap-2 text-note">
            <Eye className="size-5 shrink-0" aria-hidden />
            Compare every group after you paste it
          </p>
        )}
      </Panel>
      <div className="mt-6">
        <Facts
          items={[
            ["Network", network, Waypoints],
            ["Memo", "Not needed", StickyNote],
          ]}
        />
      </div>
      <Rows>
        <RowLink icon={Building2} to="exchange">
          From an Exchange
        </RowLink>
        {hasBridge && (
          <RowLink icon={Blocks} to="base" hint="With an Ethereum wallet">
            From Base
          </RowLink>
        )}
      </Rows>
    </Page>
  );
}
