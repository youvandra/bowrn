import { BowrnError, type Terms } from "@bowrn/sdk";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { useSignedIn } from "../../session/session.ts";
import { explain } from "../../wallet/explain.ts";
import { type Status, statusKey, useBowrn, useTerms } from "../../wallet/wallet.ts";
import { AgreeScreen } from "../screens/Agree.tsx";
import { OpeningScreen } from "../screens/Opening.tsx";
import { Loading, Trouble } from "../screens/Waiting.tsx";

const SLOW_MS = 20_000;
export const OPENING = ["opening"];

/** Shows the exact terms, and signs those and no others. Opens a new or closed address, or restores a paused one. */
export function AgreePage({ status }: { status: Status }) {
  const isRestoring = status?.state === "frozen";
  const { signer } = useSignedIn();
  const bowrn = useBowrn();
  const client = useQueryClient();
  const navigate = useNavigate();
  const terms = useTerms();
  const [step, setStep] = useState(0);

  const opening = useMutation({
    mutationKey: OPENING,
    mutationFn: async (agreed: Terms) => {
      setStep(0);
      const request = { signer: await signer(), terms: agreed, onSigned: () => setStep(1) };
      const account = await (isRestoring ? bowrn.restore(request) : bowrn.open(request));
      setStep(2);
      return account.status();
    },
    onSuccess: (opened) => {
      client.setQueryData(statusKey(opened.address), opened);
      navigate("/app/receive", { replace: true });
    },
    onError: (error) => {
      if (error instanceof BowrnError && error.code === "terms_changed") void terms.refetch();
    },
  });
  const isSlow = useIsSlow(opening.isPending);

  if (opening.isPending || opening.isSuccess)
    return <OpeningScreen step={step} isSlow={isSlow && step > 0} />;
  // It opened on an earlier visit, or in another window.
  if (status?.state === "waiting" || status?.state === "active") return <Navigate to="/app" replace />;
  if (terms.data) {
    return (
      <AgreeScreen
        terms={terms.data}
        now={new Date()}
        isRestoring={isRestoring}
        back={status ? "/app" : "/"}
        error={opening.error ? explain(opening.error) : undefined}
        onAgree={() => opening.mutate(terms.data)}
      />
    );
  }
  return terms.error ? <Trouble error={terms.error} onRetry={terms.refetch} /> : <Loading />;
}

function useIsSlow(isPending: boolean): boolean {
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    if (!isPending) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [isPending]);
  return isSlow;
}
