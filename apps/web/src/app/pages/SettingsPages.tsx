import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Navigate } from "react-router";
import { useSignedIn } from "../../session/session.ts";
import { config } from "../../wallet/config.ts";
import { KeyScreen, SettingsScreen } from "../screens/Settings.tsx";

export function SettingsPage({ address }: { address: string }) {
  const { name, canExportKey, signOutWarning, signOut } = useSignedIn();
  const client = useQueryClient();
  return (
    <SettingsScreen
      address={address}
      name={name}
      network={config.isTestnet ? "Stellar testnet" : "Stellar"}
      canExportKey={canExportKey}
      signOutWarning={signOutWarning}
      onSignOut={() => void signOut().then(() => client.clear())}
    />
  );
}

export function KeyPage() {
  const { canExportKey, exportKey } = useSignedIn();
  const shown = useMutation({ mutationFn: exportKey, gcTime: 0 });
  if (!canExportKey) return <Navigate to="/app/settings" replace />;
  return (
    <KeyScreen
      secret={shown.data}
      isBusy={shown.isPending}
      error={shown.isError ? "The key could not be shown. Try again." : undefined}
      onExport={() => shown.mutate()}
    />
  );
}
