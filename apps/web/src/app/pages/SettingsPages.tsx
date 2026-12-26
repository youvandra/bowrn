import { useMutation } from "@tanstack/react-query";
import { useEffect } from "react";
import { Navigate } from "react-router";
import { useSignedIn } from "../../session/session.ts";
import { useSignOut } from "../../session/useSignOut.ts";
import { toast } from "../../ui/toast.ts";
import { config } from "../../wallet/config.ts";
import { KeyScreen, SettingsScreen } from "../screens/Settings.tsx";

export function SettingsPage({ address }: { address: string }) {
  const { name, canExportKey, signOutWarning } = useSignedIn();
  return (
    <SettingsScreen
      address={address}
      name={name}
      network={config.networkName}
      canExportKey={canExportKey}
      signOutWarning={signOutWarning}
      onSignOut={useSignOut()}
    />
  );
}

const SHOWN_MS = 60_000;

export function KeyPage() {
  const { canExportKey, exportKey } = useSignedIn();
  const {
    data: secret,
    isPending,
    mutate,
    reset,
  } = useMutation({
    mutationFn: exportKey,
    gcTime: 0,
    onError: () =>
      toast.show({ tone: "problem", title: "The key could not be shown", text: "Nobody saw it." }),
  });
  // A screen that is left open does not keep showing it.
  useEffect(() => {
    if (!secret) return;
    const timer = setTimeout(reset, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [secret, reset]);
  if (!canExportKey) return <Navigate to="/app/settings" replace />;
  return <KeyScreen secret={secret} isBusy={isPending} onExport={() => mutate()} onHide={reset} />;
}
