import type { AddressStatus, PaymentRequest } from "@bowrn/sdk";
import { fromUnits, toUnits } from "@bowrn/sdk/protocol";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router";
import { useSignedIn } from "../../session/session.ts";
import { config } from "../../wallet/config.ts";
import { explain, fieldOf } from "../../wallet/explain.ts";
import type { Transfer } from "../../wallet/history.ts";
import {
  type Draft,
  EMPTY_DRAFT,
  readDraft,
  resume,
  type SavedPayment,
  savedPayment,
  send,
} from "../../wallet/payment.ts";
import { useBowrn, useHistory } from "../../wallet/wallet.ts";
import { type Outcome, ResultScreen } from "../screens/Result.tsx";
import { type Receiver, ReviewScreen, type SendErrors, SendScreen } from "../screens/Send.tsx";

const RESULT = "/app/send/result";
const BAD_AMOUNT: SendErrors = { amount: "Write an amount above zero, such as 8 or 1,000.50." };

/** Write, review, result. One payment at a time: while one has no answer, there is no other. */
export function SendPages({ status }: { status: AddressStatus }) {
  const { address, usdc } = status;
  const { signer } = useSignedIn();
  const bowrn = useBowrn();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { data: transfers = [] } = useHistory(address);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [request, setRequest] = useState<PaymentRequest>();
  const [errors, setErrors] = useState<SendErrors>({});
  const [current, setCurrent] = useState<{ saved: SavedPayment; outcome: Outcome } | undefined>(() => {
    const saved = savedPayment(address);
    return saved && { saved, outcome: "unknown" };
  });

  const connect = async () => bowrn.connect({ signer: await signer() });
  const finish = (outcome: Outcome) => {
    setCurrent((before) => before && { ...before, outcome });
    void client.invalidateQueries();
  };
  const outcomeOf = ({ status }: { status: "confirmed" | "failed" | "pending" }): Outcome =>
    status === "pending" ? "unknown" : status;

  const check = useMutation({
    mutationFn: async (wanted: PaymentRequest) => (await connect()).checkPayment(wanted),
    onSuccess: (_, wanted) => {
      setRequest(wanted);
      navigate("/app/send/review");
    },
    onError: (error) => setErrors({ [fieldOf(error) ?? "all"]: explain(error) }),
  });
  const payment = useMutation({
    mutationFn: async (wanted: PaymentRequest) =>
      send(await connect(), wanted, (saved) => {
        setCurrent({ saved, outcome: "sending" });
        navigate(RESULT, { replace: true });
      }),
    onSuccess: (sent) => finish(outcomeOf(sent)),
    onError: () => finish("unknown"),
  });
  const recheck = useMutation({
    mutationFn: async (saved: SavedPayment) => {
      setCurrent({ saved, outcome: "sending" });
      return resume(await connect(), saved);
    },
    onSuccess: (sent) => finish(outcomeOf(sent)),
    onError: () => finish("unknown"),
  });

  const review = (typed: Draft) => {
    setDraft(typed);
    setErrors({});
    const wanted = readDraft(typed);
    if (wanted) check.mutate(wanted);
    else setErrors(BAD_AMOUNT);
  };
  const isOpen = current?.outcome === "unknown" || current?.outcome === "sending";
  const unlessOpen = (page: React.ReactNode) => (isOpen ? <Navigate to={RESULT} replace /> : page);

  return (
    <Routes>
      <Route
        index
        element={unlessOpen(
          <SendScreen
            available={usdc}
            draft={draft}
            errors={errors}
            isBusy={check.isPending}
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
              receiver={receiverOf(request.to, transfers)}
              isBusy={payment.isPending}
              error={payment.error ? explain(payment.error) : undefined}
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
              error={recheck.error ? explain(recheck.error) : undefined}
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

function leftAfter(balance: string, amount: string): string {
  const left = toUnits(balance) - toUnits(amount);
  return fromUnits(left > 0n ? left : 0n);
}

const ends = (address: string) => address.slice(0, 4) + address.slice(-4);

/** Thieves send dust from addresses that begin and end like one you know, and hope it gets copied. */
function receiverOf(to: string, transfers: Transfer[]): Receiver {
  if (transfers.some(({ direction, other }) => direction === "out" && other === to)) return "known";
  return transfers.some(({ other }) => other !== to && ends(other) === ends(to)) ? "lookalike" : "new";
}
