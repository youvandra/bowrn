import type { AddressStatus } from "@bowrn/sdk";
import { BowrnError } from "@bowrn/sdk";
import { QueryClient, QueryClientProvider, useIsMutating } from "@tanstack/react-query";
import { CloudOff } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { SessionProvider } from "../session/SessionProvider.tsx";
import { useSession, useSignedIn } from "../session/session.ts";
import { useSignOut } from "../session/useSignOut.ts";
import { PAGES } from "../site/pages.ts";
import { Answers, HELP } from "../ui/Answers.tsx";
import type { Pose } from "../ui/letterbox/Letterbox.tsx";
import { config } from "../wallet/config.ts";
import { useHistory, useStatus } from "../wallet/wallet.ts";
import { Frame, Page } from "./Frame.tsx";
import { AgreePage, OPENING } from "./pages/AgreePage.tsx";
import { HomePage } from "./pages/HomePage.tsx";
import { ImportKeyPage } from "./pages/ImportKeyPage.tsx";
import { RequestPages } from "./pages/RequestPages.tsx";
import { SendPages } from "./pages/SendPages.tsx";
import { KeyPage, SettingsPage } from "./pages/SettingsPages.tsx";
import { SignInPage } from "./pages/SignInPage.tsx";
import { ActivityList, MissingPayments } from "./screens/Activity.tsx";
import { ExchangeScreen } from "./screens/Exchange.tsx";
import { ReceiveScreen } from "./screens/Receive.tsx";
import { Loading, Trouble } from "./screens/Waiting.tsx";
import { timeOf } from "./text.ts";

/** Loaded when it is opened: it brings the code for Ethereum wallets. */
const BridgePage = lazy(() =>
  import("../bridge/BridgePage.tsx").then(({ BridgePage }) => ({ default: BridgePage })),
);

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

function Starting() {
  const { pathname } = useLocation();
  return (
    <Frame box="loading" hasBoxOnPhone={pathname === "/app"}>
      <Loading />
    </Frame>
  );
}

/** The coin is inside as soon as there is money, also before the opening fee is paid. */
const poseOf = (status: AddressStatus | null | undefined): Pose =>
  status?.state === "waiting" && Number(status.usdc) > 0 ? "active" : (status?.state ?? "closed");

/** The door opens a little further with each step of an opening. */
const OPENING_POSES: Pose[] = ["signing", "opening", "checking"];

function Pages() {
  const session = useSession();
  usePageStart();
  if (session.phase === "loading") return <Starting />;
  if (session.phase === "in") return <Wallet />;
  return (
    <Frame box="closed" hasBoxOnPhone>
      <Routes>
        <Route path="signin" element={<SignInPage signIn={session.signIn} />} />
        {session.signIn.by === "device" && (
          <Route path="signin/key" element={<ImportKeyPage signIn={session.signIn} />} />
        )}
        <Route path="*" element={<Navigate to="/app/signin" replace />} />
      </Routes>
    </Frame>
  );
}

function Wallet() {
  const { data, isError, isFetching, error, dataUpdatedAt, refetch } = useStatus();
  const signOut = useSignOut();
  const isOpening = useIsMutating({ mutationKey: OPENING }) > 0;
  const [step, setStep] = useState(0);
  const { pathname } = useLocation();
  // While an address opens for the first time, its key is new and the service may not know it yet.
  if (data === undefined && !isOpening) {
    if (!isError) return <Starting />;
    return (
      <Frame box="closed" hasBoxOnPhone={pathname === "/app"} aside={<OtherSignIn />}>
        <Trouble error={error} isBusy={isFetching} onRetry={refetch} onSignOut={signOut} />
      </Frame>
    );
  }
  return (
    <Frame
      box={(isOpening && OPENING_POSES[step]) || poseOf(data)}
      address={data?.address}
      hasBoxOnPhone={isOpening || pathname === "/app"}
      aside={<OtherSignIn />}
      banner={data && <StaleBanner isFailing={isError} readAt={dataUpdatedAt} />}
    >
      <Routes>
        {/* One place for every state, so the page that opens an address stays while the state changes. */}
        <Route path="agree" element={<AgreePage status={data ?? null} step={step} onStep={setStep} />} />
        <Route path="*" element={data ? <Opened status={data} /> : <Navigate to="/app/agree" replace />} />
      </Routes>
    </Frame>
  );
}

/** For someone who signed in with the wrong email, before there is a wallet with settings. */
function OtherSignIn() {
  const { signOutWarning } = useSignedIn();
  const signOut = useSignOut();
  if (signOutWarning) return null;
  return (
    <button
      type="button"
      onClick={signOut}
      className="-mr-3 min-h-11 px-3 text-note text-ink-2 hover:text-ink"
    >
      Sign Out
    </button>
  );
}

function Opened({ status }: { status: AddressStatus }) {
  const { address, state } = status;
  const signOut = useSignOut();
  const canReceive = state === "waiting" || state === "active";
  const home = <Navigate to="/app" replace />;
  return (
    <Routes>
      <Route index element={<HomePage status={status} />} />
      <Route
        path="receive"
        element={
          canReceive ? (
            <ReceiveScreen
              address={address}
              network={config.networkName}
              hasBridge={config.isTestnet}
              canShare={"share" in navigator}
            />
          ) : (
            home
          )
        }
      />
      <Route path="receive/exchange" element={canReceive ? <ExchangeScreen address={address} /> : home} />
      <Route
        path="receive/base"
        element={
          canReceive && config.isTestnet ? (
            <Suspense fallback={<Loading />}>
              <BridgePage status={status} />
            </Suspense>
          ) : (
            home
          )
        }
      />
      <Route path="send/*" element={state === "active" ? <SendPages status={status} /> : home} />
      <Route path="requests/*" element={state === "active" ? <RequestPages onSignOut={signOut} /> : home} />
      <Route path="activity" element={<ActivityPage status={status} />} />
      <Route path="settings" element={<SettingsPage address={address} />} />
      <Route path="settings/key" element={<KeyPage />} />
      <Route
        path="settings/help"
        element={
          <Page title="Help" back="/app/settings">
            <Answers items={HELP} />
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
      {isError && <MissingPayments />}
      <ActivityList events={status.events} transfers={transfers} explorer={config.explorer} />
    </Page>
  );
}

function StaleBanner({ isFailing, readAt }: { isFailing: boolean; readAt: number }) {
  const isOnline = useSyncExternalStore(watchConnection, () => navigator.onLine);
  if (isOnline && !isFailing) return null;
  return (
    <p role="status" className="flex items-center justify-center gap-2.5 bg-amber px-5 py-2.5 text-note">
      <CloudOff className="size-4.5 shrink-0" aria-hidden />
      <span>
        {isOnline ? "bowrn isn’t answering." : "You’re offline."} Balance from{" "}
        {timeOf(new Date(readAt).toISOString())}.
      </span>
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

/** What the browser's tab and its history call each page. */
const TITLES: Record<string, string> = {
  "/app/signin": "Sign in",
  "/app/signin/key": "Import your key",
  "/app/agree": "Open your address",
  "/app/receive": "Receive",
  "/app/receive/exchange": "From an exchange",
  "/app/receive/base": "From Base",
  "/app/send": "Send",
  "/app/send/review": "Check your payment",
  "/app/send/result": "Payment",
  "/app/requests": "Requests",
  "/app/requests/new": "New request",
  "/app/activity": "Activity",
  "/app/settings": "Settings",
  "/app/settings/key": "Export your key",
  "/app/settings/help": "Help",
};

/** Another page starts at its top, and the keyboard and the screen reader start at its title. */
function usePageStart() {
  const { pathname } = useLocation();
  const shown = useRef(pathname);
  useEffect(() => {
    const other = pathname.startsWith("/app/requests/") ? "Request" : "Wallet";
    document.title = `${TITLES[pathname] ?? other} · bowrn`;
  }, [pathname]);
  useEffect(
    () => () => {
      document.title = PAGES["/"].title;
    },
    [],
  );
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    scrollTo(0, 0);
    const title = document.querySelector("h1");
    title?.setAttribute("tabindex", "-1");
    title?.focus({ preventScroll: true });
  }, [pathname]);
}
