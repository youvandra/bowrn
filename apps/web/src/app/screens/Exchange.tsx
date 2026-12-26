import { CopyButton } from "../../ui/CopyButton.tsx";
import { Withdrawal } from "../../ui/Withdrawal.tsx";
import { Page } from "../Frame.tsx";

export const ExchangeScreen = ({ address }: { address: string }) => (
  <Page
    title="Withdraw to bowrn"
    back="/app/receive"
    foot={<CopyButton text={address}>Copy Address</CopyButton>}
  >
    <p className="mb-6 text-ink-2">Choose these at your exchange.</p>
    <Withdrawal />
  </Page>
);
