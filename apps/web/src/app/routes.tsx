import type { AddressStatus } from "@bowrn/sdk";
import { BowrnError } from "@bowrn/sdk";
import { QueryClient, QueryClientProvider, useIsMutating } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, useSyncExternalStore } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { SessionProvider } from "../session/SessionProvider.tsx";
import { useSession, useSignedIn } from "../session/session.ts";
import { Answers } from "../ui/Answers.tsx";
import { config } from "../wallet/config.ts";
import { useHistory, useStatus } from "../wallet/wallet.ts";
import { Frame, Page } from "./Frame.tsx";
import { AgreePage, OPENING } from "./pages/AgreePage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { SendPages } from "./pages/SendPages.tsx";
import { KeyPage, SettingsPage } from "./pages/SettingsPages.tsx";
import { SignInPage } from "./pages/SignInPage.tsx";
import { ActivityList } from "./screens/Activity.tsx";
import { ExchangeScreen } from "./screens/Exchange.tsx";
import { ReceiveScreen } from "./screens/Receive.tsx";
import { Loading, Trouble } from "./screens/Waiting.tsx";
import { timeOf } from "./text.ts";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      // The SDK already repeats what was lost on the way.
      retry: (count, error) => count < 2 && !(error instanceof BowrnError),
    },
  },
});

export const AppRoutes = () => (
  <QueryClientProvider client={client}>
    <Suspense fallback={<Starting />}>
      <SessionProvider>
        <Pages />
      </SessionProvider>
    </Suspense>
  </QueryClientProvider>
);

const Starting = () => (
  <Frame box={undefined}>
    <Loading />
  </Frame>
);

function Pages() {
  const session = useSession();
  usePageStart();
  if (session.phase === "loading") return <Starting />;
  if (session.phase === "in") return <Wallet />;
  return (
    <Frame box="closed" hasBoxOnPhone>
      <Routes>
        <Route path="signin" element={<SignInPage signIn={session.signIn} />} />
        <Route path="*" element={<Navigate to="/app/signin" replace />} />
      </Routes>
    </Frame>
  );
}

function Wallet() {
  const { data, isError, error, dataUpdatedAt, refetch } = useStatus();
  const isOpening = useIsMutating({ mutationKey: OPENING }) > 0;
  const { pathname } = useLocation();
  // While an address opens for the first time, its key is new and the service may not know it yet.
  if (data === undefined && !isOpening) {
    return (
      <Frame box={undefined}>{isError ? <Trouble error={error} onRetry={refetch} /> : <Loading />}</Frame>
    );
  }
  return (
    <Frame
      box={data?.state ?? "closed"}
      address={data?.address}
      hasBoxOnPhone={isOpening || pathname === "/app"}
      aside={<OtherSignIn />}
      banner={data && <StaleBanner isFailing={isError} readAt={dataUpdatedAt} />}
    >
      <Routes>
        {/* One place for every state, so the page that opens an address stays while the state changes. */}
        <Route path="agree" element={<AgreePage status={data ?? null} />} />
        <Route path="*" element={data ? <Opened status={data} /> : <Navigate to="/app/agree" replace />} />
      </Routes>
    </Frame>
  );
}

/** For someone who signed in with the wrong email, before there is a wallet with settings. */
function OtherSignIn() {
  const { signOut, signOutWarning } = useSignedIn();
  if (signOutWarning) return null;
  return (
    <button
      type="button"
      onClick={() => void signOut().then(() => client.clear())}
      className="-mr-3 min-h-11 px-3 text-note text-ink-2 hover:text-ink"
    >
      Sign Out
    </button>
  );
}

function Opened({ status }: { status: AddressStatus }) {
  const { address, state } = status;
  const canReceive = state === "waiting" || state === "active";
  const home = <Navigate to="/app" replace />;
  return (
    <Routes>
      <Route index element={<HomePage status={status} />} />
      <Route path="receive" element={canReceive ? <ReceiveScreen address={address} /> : home} />
      <Route path="receive/exchange" element={canReceive ? <ExchangeScreen /> : home} />
      <Route path="send/*" element={state === "active" ? <SendPages status={status} /> : home} />
      <Route path="activity" element={<ActivityPage status={status} />} />
      <Route path="settings" element={<SettingsPage address={address} />} />
      <Route path="settings/key" element={<KeyPage />} />
      <Route
        path="settings/help"
        element={
          <Page title="Help" back="/app/settings">
            <Answers />
          </Page>
        }
      />
      <Route path="*" element={home} />
    </Routes>
  );
}

function ActivityPage({ status }: { status: AddressStatus }) {
  const { data: transfers = [], isError } = useHistory(status.address);
  return (
    <Page title="Activity">
      {isError && (
        <p className="mb-4 text-ink-2">Stellar isn’t answering, so payments may be missing here.</p>
      )}
      <ActivityList events={status.events} transfers={transfers} explorer={config.explorer} />
    </Page>
  );
}

function StaleBanner({ isFailing, readAt }: { isFailing: boolean; readAt: number }) {
  const isOnline = useSyncExternalStore(watchConnection, () => navigator.onLine);
  if (isOnline && !isFailing) return null;
  return (
    <p role="status" className="bg-amber px-5 py-2.5 text-center text-note">
      {isOnline ? "bowrn isn’t answering." : "You’re offline."} Balance from{" "}
      {timeOf(new Date(readAt).toISOString())}.
    </p>
  );
}
function watchConnection(onChange: () => void) {
  addEventListener("online", onChange);
  addEventListener("offline", onChange);
  return () => {
    removeEventListener("online", onChange);
    removeEventListener("offline", onChange);
  };
}

/** Another page starts at its top, and the keyboard and the screen reader start at its title. */
function usePageStart() {
  const { pathname } = useLocation();
  const shown = useRef(pathname);
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    scrollTo(0, 0);
    const title = document.querySelector("h1");
    title?.setAttribute("tabindex", "-1");
    title?.focus({ preventScroll: true });
  }, [pathname]);
}
