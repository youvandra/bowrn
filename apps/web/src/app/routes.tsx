import type { AddressStatus } from "@bowrn/sdk";
import { BowrnError } from "@bowrn/sdk";
import { QueryClient, QueryClientProvider, useIsMutating } from "@tanstack/react-query";
import { Suspense, useEffect, useRef, useSyncExternalStore } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { SessionProvider } from "../session/SessionProvider.tsx";
import { useSession } from "../session/session.ts";
import { config } from "../wallet/config.ts";
import { useHistory, useStatus } from "../wallet/wallet.ts";
import { AgreePage, OPENING } from "./pages/AgreePage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { SendPages } from "./pages/SendPages.tsx";
import { KeyPage, SettingsPage } from "./pages/SettingsPages.tsx";
import { SignInPage } from "./pages/SignInPage.tsx";
import { Focused, Page, Shell } from "./Shell.tsx";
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
    <Suspense fallback={<Loading />}>
      <SessionProvider>
        <Pages />
      </SessionProvider>
    </Suspense>
  </QueryClientProvider>
);

function Pages() {
  const session = useSession();
  useTitleFocus();
  if (session.phase === "loading") return <Loading />;
  if (session.phase === "in") return <Wallet />;
  return (
    <Routes>
      <Route
        path="signin"
        element={
          <Focused>
            <SignInPage signIn={session.signIn} />
          </Focused>
        }
      />
      <Route path="*" element={<Navigate to="/app/signin" replace />} />
    </Routes>
  );
}

function Wallet() {
  const { data, isError, error, dataUpdatedAt, refetch } = useStatus();
  const isOpening = useIsMutating({ mutationKey: OPENING }) > 0;
  // While an address opens for the first time, its key is new and the service may not know it yet.
  if (data === undefined && !isOpening)
    return isError ? <Trouble error={error} onRetry={refetch} /> : <Loading />;
  return (
    <>
      {data && <StaleBanner isFailing={isError} readAt={dataUpdatedAt} />}
      <Routes>
        {/* One place for every state, so the page that opens an address stays while the state changes. */}
        <Route
          path="agree"
          element={
            <Focused>
              <AgreePage status={data ?? null} />
            </Focused>
          }
        />
        <Route path="*" element={data ? <Opened status={data} /> : <Navigate to="/app/agree" replace />} />
      </Routes>
    </>
  );
}

function Opened({ status }: { status: AddressStatus }) {
  const { address, state } = status;
  const canReceive = state === "waiting" || state === "active";
  const home = <Navigate to="/app" replace />;
  const focused = (page: React.ReactNode) => <Focused>{page}</Focused>;
  return (
    <Routes>
      <Route
        index
        element={
          <Shell isWide>
            <HomePage status={status} />
          </Shell>
        }
      />
      <Route path="receive" element={canReceive ? focused(<ReceiveScreen address={address} />) : home} />
      <Route path="receive/exchange" element={focused(<ExchangeScreen />)} />
      <Route path="send/*" element={state === "active" ? focused(<SendPages status={status} />) : home} />
      <Route
        path="activity"
        element={
          <Shell>
            <ActivityPage status={status} />
          </Shell>
        }
      />
      <Route
        path="settings"
        element={
          <Shell>
            <SettingsPage address={address} />
          </Shell>
        }
      />
      <Route path="settings/key" element={focused(<KeyPage />)} />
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

/** After a move to another page, the keyboard and the screen reader start at its title. */
function useTitleFocus() {
  const { pathname } = useLocation();
  const shown = useRef(pathname);
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    const title = document.querySelector("h1");
    title?.setAttribute("tabindex", "-1");
    title?.focus();
  }, [pathname]);
}
