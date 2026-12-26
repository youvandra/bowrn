import { type AddressStatus, BowrnError, type PaymentRequest } from "@bowrn/sdk";
import { fromUnits, toUnits } from "@bowrn/sdk/protocol";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router";
import { useSignedIn } from "../../session/session.ts";
import { CopyButton } from "../../ui/CopyButton.tsx";
import { config } from "../../wallet/config.ts";
import {
  type Draft,
  type DraftErrors,
  EMPTY_DRAFT,
  keepDraft,
  keptDraft,
  problemOf,
  readDraft,
} from "../../wallet/draft.ts";
import { explain, fieldOf } from "../../wallet/explain.ts";
import { FailureNotice } from "../../wallet/FailureNotice.tsx";
import { showFailure } from "../../wallet/failure.ts";
import { resume, type SavedPayment, savedPayment, send } from "../../wallet/payment.ts";
import type { Transfer } from "../../wallet/transfers.ts";
import { useBowrn, useHistory } from "../../wallet/wallet.ts";
import { type Outcome, ResultScreen } from "../screens/Result.tsx";
import { type Receiver, ReviewScreen, SendScreen } from "../screens/Send.tsx";

const RESULT = "/app/send/result";

/** Write, review, result. One payment at a time: while one has no answer, there is no other. */
export function SendPages({ status }: { status: AddressStatus }) {
  const { address, usdc } = status;
  const { signer } = useSignedIn();
  const bowrn = useBowrn();
  const client = useQueryClient();
  const navigate = useNavigate();
  const history = useHistory(address);
  const [draft, setDraft] = useState<Draft>(() => keptDraft(address));
  // A reload does not come by here. Leaving Send does, and then the payment is given up.
  useEffect(() => () => keepDraft(address, undefined), [address]);
  const [request, setRequest] = useState<PaymentRequest>();
  const [errors, setErrors] = useState<DraftErrors>({});
  const [current, setCurrent] = useState<{ saved: SavedPayment; outcome: Outcome } | undefined>(() => {
    const saved = savedPayment(address);
    return saved && { saved, outcome: "unknown" };
  });

  // Asks Stellar only, so paying works while the bowrn service is down.
  const connect = async () => bowrn.account({ signer: await signer() });
  const finish = (outcome: Outcome) => {
    setCurrent((before) => before && { ...before, outcome });
    if (outcome === "confirmed") {
      setDraft(EMPTY_DRAFT);
      keepDraft(address, undefined);
    }
    void client.invalidateQueries();
  };
  const outcomeOf = ({ status }: { status: "confirmed" | "failed" | "pending" }): Outcome =>
    status === "pending" ? "unknown" : status;

  const check = useMutation({
    mutationFn: async (wanted: PaymentRequest) => (await connect()).checkPayment(wanted),
    onError: (error) => {
      const field = fieldOf(error);
      if (field) setErrors({ [field]: explain(error).title });
      else showFailure(error);
    },
  });
  const payment = useMutation({
    // The payment before this one is done, and an error now is not about it.
    onMutate: () => setCurrent(undefined),
    mutationFn: async (wanted: PaymentRequest) =>
      send(await connect(), wanted, (saved) => {
        setCurrent({ saved, outcome: "sending" });
        navigate(RESULT, { replace: true });
      }),
    onSuccess: (sent) => finish(outcomeOf(sent)),
    onError: (error) => {
      // Before it was signed nothing left, and the review is still there. After that nobody knows yet.
      if (savedPayment(address)) finish("unknown");
      else showFailure(error);
    },
  });
  const recheck = useMutation({
    mutationFn: async (saved: SavedPayment) => {
      setCurrent({ saved, outcome: "sending" });
      return resume(await connect(), saved);
    },
    onSuccess: (sent) => finish(outcomeOf(sent)),
    onError: (error) => {
      finish("unknown");
      showFailure(error);
    },
  });

  const review = (typed: Draft) => {
    setDraft(typed);
    const found = {
      to: problemOf("to", typed, status),
      amount: problemOf("amount", typed, status),
      memo: problemOf("memo", typed, status),
    };
    setErrors(found);
    const wanted = readDraft(typed);
    if (wanted && !found.to && !found.amount && !found.memo) {
      keepDraft(address, typed);
      check.mutate(wanted, {
        // Given here and not above, so it does not pull back someone who has left the page.
        onSuccess: () => {
          setRequest(wanted);
          navigate("/app/send/review");
        },
      });
    }
  };
  const isOpen = current?.outcome === "unknown" || current?.outcome === "sending";
  const unlessOpen = (page: React.ReactNode) => (isOpen ? <Navigate to={RESULT} replace /> : page);

  return (
    <Routes>
      <Route
        index
        element={unlessOpen(
          <SendScreen
            payer={status}
            draft={draft}
            errors={errors}
            notice={<PayFailure address={address} error={!fieldOf(check.error) && check.error} />}
            isBusy={check.isPending}
            onErrors={setErrors}
            onReview={review}
          />,
        )}
      />
      <Route
        path="review"
        element={unlessOpen(
          request ? (
            <ReviewScreen
              request={request}
              left={leftAfter(usdc, request.amount)}
              receiver={receiverOf(request.to, history)}
              isBusy={payment.isPending}
              notice={<PayFailure address={address} error={payment.error} />}
              onSend={() => payment.mutate(request)}
            />
          ) : (
            <Navigate to="/app/send" replace />
          ),
        )}
      />
      <Route
        path="result"
        element={
          current ? (
            <ResultScreen
              outcome={current.outcome}
              {...current.saved}
              explorer={config.explorer}
              onCheck={() => recheck.mutate(current.saved)}
            />
          ) : (
            <Navigate to="/app" replace />
          )
        }
      />
    </Routes>
  );
}

/** What keeps a payment from leaving. Missing XLM has to be sent here, so the address is offered with it. */
const PayFailure = ({ address, error }: { address: string; error: unknown }) => (
  <FailureNotice
    error={error}
    action={
      error instanceof BowrnError &&
      error.code === "insufficient_xlm" && (
        <CopyButton size="small" text={address}>
          Copy Address
        </CopyButton>
      )
    }
  />
);

function leftAfter(balance: string, amount: string): string {
  const left = toUnits(balance) - toUnits(amount);
  return fromUnits(left > 0n ? left : 0n);
}

const ends = (address: string) => address.slice(0, 4) + address.slice(-4);

/** Thieves send dust from addresses that begin and end like one you know, and hope it gets copied. */
function receiverOf(
  to: string,
  { data: transfers, isError }: { data: Transfer[] | undefined; isError: boolean },
): Receiver {
  if (!transfers) return { is: isError ? "unread" : "reading" };
  if (transfers.some(({ direction, other }) => direction === "out" && other === to)) return { is: "known" };
  const twin = transfers.find(({ other }) => other !== to && ends(other) === ends(to));
  return twin ? { is: "lookalike", known: twin.other } : { is: "new" };
}
