import { QueryClient, QueryClientProvider, type UseQueryResult } from "@tanstack/react-query";
import { Facts } from "../ui/Facts.tsx";
import { config } from "../wallet/config.ts";
import { useHealth } from "../wallet/health.ts";
import { TextPage } from "./Site.tsx";

const client = new QueryClient();
const OPENINGS = {
  accepting: "Open",
  full: "Every place is taken",
  paused: "Paused",
} as const;

export const StatusPage = () => (
  <TextPage title="Status" lead="What answers right now, asked from your browser every 15 seconds.">
    <QueryClientProvider client={client}>
      <Checks />
    </QueryClientProvider>
  </TextPage>
);

function Checks() {
  const { service, openings, stellar } = useHealth();
  return (
    <div aria-live="polite" className="border-line border-b">
      <Facts
        items={[
          ["bowrn service", stateOf(service)],
          [
            "New addresses",
            openings.data ? OPENINGS[openings.data] : openings.isError ? "Unknown" : "Asking",
          ],
          [config.isTestnet ? "Stellar testnet" : "Stellar", stateOf(stellar)],
        ]}
      />
      <p className="border-line border-t py-4 text-ink-2">
        An active address does not depend on bowrn. Its USDC stays on Stellar whatever this page says.
      </p>
    </div>
  );
}

function stateOf({ data, isPending }: UseQueryResult<boolean>) {
  if (isPending) return "Asking";
  return data ? "Working" : <span className="text-danger">Not answering</span>;
}
