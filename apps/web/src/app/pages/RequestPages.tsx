import type { Invoice } from "@bowrn/sdk";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Navigate, Route, Routes, useNavigate, useParams } from "react-router";
import { useSignedIn } from "../../session/session.ts";
import { toast } from "../../ui/toast.ts";
import { config } from "../../wallet/config.ts";
import { readAmount } from "../../wallet/draft.ts";
import { FailureNotice } from "../../wallet/FailureNotice.tsx";
import { PLACES, showFailure, useLimit } from "../../wallet/failure.ts";
import {
  keepNote,
  linkTo,
  noteOf,
  problemOfRequest,
  requestsKey,
  useRequests,
} from "../../wallet/requests.ts";
import { useBowrn, useOpenings } from "../../wallet/wallet.ts";
import { NewRequestScreen, RequestScreen, RequestsScreen, type Wish } from "../screens/Requests.tsx";
import { Loading, Trouble } from "../screens/Waiting.tsx";

/** Ask for an exact amount, and see what became of it. */
export const RequestPages = ({ onSignOut }: { onSignOut: () => void }) => (
  <Routes>
    <Route path="new" element={<NewRequestPage />} />
    <Route path="*" element={<Known onSignOut={onSignOut} />} />
  </Routes>
);

function Known({ onSignOut }: { onSignOut: () => void }) {
  const { data, error, isFetching, refetch } = useRequests();
  if (!data)
    return error ? (
      <Trouble error={error} isBusy={isFetching} onRetry={refetch} onSignOut={onSignOut} />
    ) : (
      <Loading />
    );
  return (
    <Routes>
      <Route index element={<RequestsScreen requests={data} noteOf={noteOf} />} />
      <Route path=":request" element={<RequestPage requests={data} />} />
    </Routes>
  );
}

function NewRequestPage() {
  const { address, signer } = useSignedIn();
  const bowrn = useBowrn();
  const client = useQueryClient();
  const navigate = useNavigate();
  const openings = useOpenings();
  const [problem, setProblem] = useState<string>();
  const [isInLine, setInLine] = useState(false);
  const creation = useMutation({
    mutationFn: async ({ amount, note, payWithinSeconds }: Wish) => {
      setInLine(false);
      const account = bowrn.account({ signer: await signer() });
      const onBusy = () => setInLine(true);
      const request = await account.createInvoice({
        amount: readAmount(amount) ?? "",
        payWithinSeconds,
        onBusy,
      });
      // Kept here and not when the page hears of it, because the page may be gone by then.
      if (note) keepNote(request.address, note);
      client.setQueryData<Invoice[]>(requestsKey(address), (before = []) => [request, ...before]);
      return request;
    },
    onError: (error) => {
      showFailure(error);
      void openings.refetch();
    },
  });
  const limit = useLimit(creation.error);
  return (
    <NewRequestScreen
      problem={problem}
      notice={<FailureNotice error={creation.error} />}
      isBusy={creation.isPending}
      isInLine={isInLine && creation.isPending}
      block={limit ?? (openings.data && PLACES[openings.data])}
      onChange={() => setProblem(undefined)}
      onCheck={(amount) => setProblem(problemOfRequest(amount))}
      onCreate={(wish) => {
        const found = problemOfRequest(wish.amount);
        setProblem(found);
        if (!found)
          creation.mutate(wish, {
            onSuccess: (request) => navigate(`/app/requests/${request.address}`, { replace: true }),
          });
      }}
    />
  );
}

function RequestPage({ requests }: { requests: Invoice[] }) {
  const { request: wanted } = useParams();
  const { signer } = useSignedIn();
  const bowrn = useBowrn();
  const client = useQueryClient();
  const closing = useMutation({
    mutationFn: async (address: string) => {
      const { status } = await bowrn.account({ signer: await signer() }).closeInvoice(address);
      if (status !== "confirmed")
        toast.show({
          tone: "problem",
          title: status === "failed" ? "It changed at the same moment" : "Closing has no answer yet",
          text: "This page shows what became of it in a moment.",
        });
      return status;
    },
    onError: showFailure,
    onSettled: () => client.invalidateQueries(),
  });
  const request = requests.find(({ address }) => address === wanted);
  if (!request) return <Navigate to="/app/requests" replace />;
  const note = noteOf(request.address);
  return (
    <RequestScreen
      request={request}
      note={note}
      link={linkTo(request.address, note)}
      explorer={config.explorer}
      canShare={"share" in navigator}
      notice={<FailureNotice error={closing.error} />}
      isBusy={closing.isPending || (closing.data === "confirmed" && request.state === "open")}
      onClose={() => closing.mutate(request.address)}
    />
  );
}
