import { QueryClient, QueryClientProvider, type UseQueryResult } from "@tanstack/react-query";
import { CircleCheck, CircleDashed, CirclePause, CircleX, type LucideIcon } from "lucide-react";
import { Facts } from "../ui/Facts.tsx";
import { config } from "../wallet/config.ts";
import { useHealth } from "../wallet/health.ts";
import { TextPage } from "./Site.tsx";

const client = new QueryClient();
const Light = ({ icon: Icon, look, children }: { icon: LucideIcon; look: string; children: string }) => (
  <span className="inline-flex items-center gap-2">
    <Icon className={`size-5 ${look}`} aria-hidden />
    {children}
  </span>
);
const ASKING = (
  <Light icon={CircleDashed} look="text-ink-2">
    Asking
  </Light>
);
const OPENINGS = {
  accepting: (
    <Light icon={CircleCheck} look="text-green">
      Open
    </Light>
  ),
  full: (
    <Light icon={CirclePause} look="text-ink-2">
      Every place is taken
    </Light>
  ),
  paused: (
    <Light icon={CirclePause} look="text-ink-2">
      Paused
    </Light>
  ),
} as const;

export const StatusPage = () => (
  <TextPage title="Status" lead="Asked from your browser every 15 seconds.">
    <QueryClientProvider client={client}>
      <Checks />
    </QueryClientProvider>
  </TextPage>
);

function Checks() {
  const { service, openings, reserves, stellar } = useHealth();
  const countOf = (state: keyof NonNullable<typeof reserves.data>) =>
    reserves.data ? String(reserves.data[state]) : reserves.isError ? "Unknown" : ASKING;
  return (
    <div aria-live="polite" className="border-line border-b">
      <Facts
        items={[
          ["bowrn service", stateOf(service)],
          ["New addresses", openings.data ? OPENINGS[openings.data] : openings.isError ? "Unknown" : ASKING],
          [config.networkName, stateOf(stellar)],
        ]}
      />
      <p className="border-line border-t py-4 text-ink-2">
        An active address does not depend on bowrn. Its USDC stays on Stellar whatever this page says.
      </p>
      <h2 className="mt-8 mb-4 text-lead">Addresses so far</h2>
      <Facts
        items={[
          ["Covered by bowrn", countOf("covered")],
          ["Active, reserve paid", countOf("active")],
          ["Closed, XLM returned", countOf("closed")],
        ]}
      />
    </div>
  );
}

function stateOf({ data, isPending }: UseQueryResult<boolean>) {
  if (isPending) return ASKING;
  return data ? (
    <Light icon={CircleCheck} look="text-green">
      Working
    </Light>
  ) : (
    <Light icon={CircleX} look="text-danger">
      Not answering
    </Light>
  );
}
