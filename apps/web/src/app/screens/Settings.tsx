import {
  Clock,
  Eye,
  EyeOff,
  FileText,
  Globe,
  KeyRound,
  LifeBuoy,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserRound,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { FullAddress } from "../../ui/Address.tsx";
import { Button, ButtonLink } from "../../ui/Button.tsx";
import { CopyButton } from "../../ui/CopyButton.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { Facts } from "../../ui/Facts.tsx";
import { Panel } from "../../ui/Panel.tsx";
import { Points } from "../../ui/Points.tsx";
import { RowButton, RowLink, Rows } from "../../ui/Row.tsx";
import { Turning } from "../../ui/Turning.tsx";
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
  const [isAsked, setAsked] = useState(false);
  return (
    <Page title="Settings">
      <Facts
        items={[
          ["Signed in as", name, UserRound],
          ["Network", network, Globe],
        ]}
      />
      <Panel className="mt-3 mb-6">
        <h2 className="mb-1 text-note text-ink-2">Your address</h2>
        <FullAddress address={address} />
      </Panel>
      <Rows>
        {canExportKey && (
          <RowLink icon={KeyRound} to="key">
            Export Key
          </RowLink>
        )}
        <RowLink icon={LifeBuoy} to="help">
          Help
        </RowLink>
        <RowLink icon={FileText} to="/terms">
          Terms
        </RowLink>
        <RowLink icon={ShieldCheck} to="/privacy">
          Privacy
        </RowLink>
        <RowButton icon={LogOut} onClick={signOutWarning ? () => setAsked(true) : onSignOut}>
          Sign Out
        </RowButton>
      </Rows>
      {isAsked && signOutWarning && (
        <Dialog icon={Trash2} title="Delete your key?" text={signOutWarning} onClose={() => setAsked(false)}>
          <Button look="quiet" onClick={() => setAsked(false)}>
            Keep It
          </Button>
          {canExportKey && (
            <ButtonLink to="key" look="quiet">
              <KeyRound aria-hidden />
              Export Key
            </ButtonLink>
          )}
          <Button look="danger" onClick={onSignOut}>
            <Trash2 aria-hidden />
            Delete Key
          </Button>
        </Dialog>
      )}
    </Page>
  );
}

interface KeyProps {
  /** Shown only where the sign-in provider has no window of its own for it. */
  secret: string | undefined;
  isBusy: boolean;
  onExport: () => void;
  onHide: () => void;
}

export const KeyScreen = ({ secret, isBusy, onExport, onHide }: KeyProps) => (
  <Page
    title="Export your key"
    back="/app/settings"
    foot={
      secret ? (
        <>
          <CopyButton text={secret}>Copy Key</CopyButton>
          <Button look="quiet" onClick={onHide}>
            <EyeOff aria-hidden />
            Hide
          </Button>
        </>
      ) : (
        <Button onClick={onExport} disabled={isBusy}>
          {isBusy ? <Turning /> : <Eye aria-hidden />}
          Show Key
        </Button>
      )
    }
  >
    {secret ? (
      <Panel className="appear">
        <p className="break-all font-mono leading-7">{secret}</p>
        <p className="mt-3 flex items-center gap-2 text-ink-2 text-note">
          <Clock className="size-4.5 shrink-0" aria-hidden />
          Hidden again after a minute
        </p>
      </Panel>
    ) : (
      <Points
        items={[
          [Wallet, "It opens this address in any Stellar wallet, with or without bowrn"],
          [ShieldAlert, "Whoever sees it can take everything"],
          [EyeOff, "Nobody from bowrn will ever ask for it"],
        ]}
      />
    )}
  </Page>
);
