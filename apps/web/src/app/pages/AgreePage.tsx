import { BowrnError, type Terms } from "@bowrn/sdk";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { useSignedIn } from "../../session/session.ts";
import { useSignOut } from "../../session/useSignOut.ts";
import { Button } from "../../ui/Button.tsx";
import { FailureNotice } from "../../wallet/FailureNotice.tsx";
import { PLACES, showFailure, useLimit } from "../../wallet/failure.ts";
import { type Status, statusKey, useBowrn, useOpenings, useTerms } from "../../wallet/wallet.ts";
import { AgreeScreen } from "../screens/Agree.tsx";
import { OpeningScreen } from "../screens/Opening.tsx";
import { Loading, Trouble } from "../screens/Waiting.tsx";

const SLOW_MS = 20_000;
export const OPENING = ["opening"];

interface AgreePageProps {
  status: Status;
  /** How far an opening is. The letterbox beside the page follows it. */
  step: number;
  onStep: (step: number) => void;
}

/** Shows the exact terms, and signs those and no others. Opens a new or closed address, or restores a paused one. */
export function AgreePage({ status, step, onStep }: AgreePageProps) {
  const isRestoring = status?.state === "frozen";
  const { signer } = useSignedIn();
  const signOut = useSignOut();
  const bowrn = useBowrn();
  const client = useQueryClient();
  const navigate = useNavigate();
  const terms = useTerms();
  const openings = useOpenings();

  const [isInLine, setInLine] = useState(false);
  const opening = useMutation({
    mutationKey: OPENING,
    mutationFn: async (agreed: Terms) => {
      onStep(0);
      setInLine(false);
      const request = {
        signer: await signer(),
        terms: agreed,
        onSigned: () => onStep(1),
        onBusy: () => setInLine(true),
      };
      const account = await (isRestoring ? bowrn.restore(request) : bowrn.open(request));
      onStep(2);
      return account.status();
    },
    onSuccess: (opened) => {
      client.setQueryData(statusKey(opened.address), opened);
      navigate("/app", { replace: true });
    },
    onError: (error) => {
      showFailure(error);
      void openings.refetch();
      if (error instanceof BowrnError && error.code === "terms_changed") void terms.refetch();
    },
  });
  const isSlow = useIsSlow(opening.isPending);
  const limit = useLimit(opening.error);
  // A restore keeps the place it has.
  const place = isRestoring || !openings.data ? undefined : PLACES[openings.data];

  if (opening.isPending || opening.isSuccess)
    return <OpeningScreen step={step} isSlow={isSlow && step > 0} isInLine={isInLine && step === 0} />;
  // It opened on an earlier visit, or in another window.
  if (status?.state === "waiting" || status?.state === "active") return <Navigate to="/app" replace />;
  if (terms.data) {
    return (
      <AgreeScreen
        terms={terms.data}
        now={new Date()}
        isRestoring={isRestoring}
        back={status ? "/app" : undefined}
        notice={
          <FailureNotice
            error={opening.error}
            action={
              needsSignIn(opening.error) && (
                <Button size="small" onClick={signOut}>
                  Sign In Again
                </Button>
              )
            }
          />
        }
        canAgree={!needsSignIn(opening.error)}
        block={limit ?? place}
        onAgree={() => opening.mutate(terms.data)}
      />
    );
  }
  return terms.error ? (
    <Trouble error={terms.error} isBusy={terms.isFetching} onRetry={terms.refetch} onSignOut={signOut} />
  ) : (
    <Loading />
  );
}

/** Where another sign-in is what helps. */
const SIGN_IN_ERRORS = new Set(["signed_out", "not_allowed", "not_invited"]);
const needsSignIn = (error: unknown) => error instanceof BowrnError && SIGN_IN_ERRORS.has(error.code);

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
