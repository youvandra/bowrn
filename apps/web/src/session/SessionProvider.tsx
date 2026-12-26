import { lazy, type ReactNode } from "react";
import { config } from "../wallet/config.ts";

const PrivySession = lazy(() => import("./PrivySession.tsx"));
const DeviceSession = lazy(() => import("./DeviceSession.tsx"));

export const SessionProvider = ({ children }: { children: ReactNode }) =>
  config.privyAppId ? (
    <PrivySession appId={config.privyAppId}>{children}</PrivySession>
  ) : (
    <DeviceSession>{children}</DeviceSession>
  );
