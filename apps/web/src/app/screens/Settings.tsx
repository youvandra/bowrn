import { useState } from "react";
import { FullAddress } from "../../ui/Address.tsx";
import { Alert } from "../../ui/Alert.tsx";
import { Button, ButtonLink } from "../../ui/Button.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Page } from "../Shell.tsx";

interface SettingsProps {
  address: string;
  name: string;
  network: string;
  canExportKey: boolean;
  signOutWarning: string | undefined;
  onSignOut: () => void;
}

export function SettingsScreen({
  address,
  name,
  network,
  canExportKey,
  signOutWarning,
  onSignOut,
}: SettingsProps) {
  const [isWarned, setWarned] = useState(false);
  const mustWarn = signOutWarning !== undefined && !isWarned;
  return (
    <Page
      title="Settings"
      foot={
        <>
          <Alert>{isWarned ? signOutWarning : undefined}</Alert>
          <Button look="quiet" onClick={mustWarn ? () => setWarned(true) : onSignOut}>
            {isWarned ? "Delete Key and Sign Out" : "Sign Out"}
          </Button>
        </>
      }
    >
      <Facts
        items={[
          ["Signed in as", name],
          ["Network", network],
        ]}
      />
      <h2 className="mt-6 mb-2 font-medium">Your address</h2>
      <div className="mb-6 rounded-control bg-sunken p-4">
        <FullAddress address={address} />
      </div>
      <div className="grid gap-2.5">
        {canExportKey && (
          <ButtonLink to="/app/settings/key" look="quiet">
            Export Key
          </ButtonLink>
        )}
        <ButtonLink to="/help" look="quiet">
          Help
        </ButtonLink>
      </div>
    </Page>
  );
}

interface KeyProps {
  /** Shown only where the sign-in provider has no window of its own for it. */
  secret: string | undefined;
  isBusy: boolean;
  error: string | undefined;
  onExport: () => void;
}

export const KeyScreen = ({ secret, isBusy, error, onExport }: KeyProps) => (
  <Page
    title="Export your key"
    back="/app/settings"
    foot={
      !secret && (
        <>
          <Alert>{error}</Alert>
          <Button onClick={onExport} disabled={isBusy}>
            Show My Key
          </Button>
        </>
      )
    }
  >
    <div className="grid gap-4 text-ink-2">
      <p>Your key opens this address in any Stellar wallet, with or without bowrn.</p>
      <p>Whoever sees it can take everything. bowrn never asks for it, and nobody from bowrn ever will.</p>
    </div>
    {secret && (
      <div className="mt-6 rounded-control bg-sunken p-4">
        <p className="break-all font-mono leading-7">{secret}</p>
      </div>
    )}
  </Page>
);
