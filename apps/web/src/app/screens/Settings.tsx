import { useState } from "react";
import { FullAddress } from "../../ui/Address.tsx";
import { Alert } from "../../ui/Alert.tsx";
import { Button } from "../../ui/Button.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Panel } from "../../ui/Panel.tsx";
import { RowButton, RowLink, Rows } from "../../ui/Row.tsx";
import { Page } from "../Frame.tsx";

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
  return (
    <Page title="Settings">
      <Facts
        items={[
          ["Signed in as", name],
          ["Network", network],
        ]}
      />
      <Panel className="mt-3 mb-6">
        <h2 className="mb-1 text-note text-ink-2">Your address</h2>
        <FullAddress address={address} />
      </Panel>
      {isWarned ? (
        <Panel className="grid gap-4">
          <Alert>{signOutWarning}</Alert>
          <div className="grid gap-2.5">
            <Button look="danger" onClick={onSignOut}>
              Delete Key and Sign Out
            </Button>
            <Button look="quiet" onClick={() => setWarned(false)}>
              Keep My Key
            </Button>
          </div>
        </Panel>
      ) : (
        <Rows>
          {canExportKey && <RowLink to="key">Export Key</RowLink>}
          <RowLink to="help">Help</RowLink>
          <RowLink to="/terms">Terms</RowLink>
          <RowLink to="/privacy">Privacy</RowLink>
          <RowButton onClick={signOutWarning ? () => setWarned(true) : onSignOut}>Sign Out</RowButton>
        </Rows>
      )}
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
      <Panel className="mt-6">
        <p className="break-all font-mono leading-7">{secret}</p>
      </Panel>
    )}
  </Page>
);
