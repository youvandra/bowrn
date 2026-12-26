import { Button } from "../../ui/Button.tsx";
import { explain } from "../../wallet/explain.ts";
import { Page } from "../Frame.tsx";

export const Loading = () => (
  <p role="status" className="pt-4 text-ink-2 md:pt-8">
    Loading your wallet
  </p>
);

/** Nothing could be read yet. A balance that is not known is never shown as zero. */
export const Trouble = ({ error, onRetry }: { error: unknown; onRetry: () => unknown }) => (
  <Page
    title="Your wallet can’t load right now"
    foot={<Button onClick={() => void onRetry()}>Try Again</Button>}
  >
    <p className="text-ink-2">{explain(error)}</p>
    <p className="mt-3 text-ink-2">Your USDC is on Stellar and is not affected.</p>
  </Page>
);
