import { Button } from "../../ui/Button.tsx";
import { explain } from "../../wallet/explain.ts";
import { Focused, Page } from "../Shell.tsx";

export const Loading = () => (
  <Focused>
    <p role="status" className="m-auto text-ink-2">
      Loading your wallet
    </p>
  </Focused>
);

/** Nothing could be read yet. A balance that is not known is never shown as zero. */
export const Trouble = ({ error, onRetry }: { error: unknown; onRetry: () => unknown }) => (
  <Focused>
    <Page
      title="Your wallet can’t load right now"
      foot={<Button onClick={() => void onRetry()}>Try Again</Button>}
    >
      <p className="text-ink-2">{explain(error)}</p>
      <p className="mt-3 text-ink-2">Your USDC is on Stellar and is not affected.</p>
    </Page>
  </Focused>
);
