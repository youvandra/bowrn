import { ArrowRight, Hourglass, KeyRound, Trash2, Waypoints } from "lucide-react";
import { useState } from "react";
import { type Block, Button, ButtonLink } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Points } from "../../ui/Points.tsx";
import { Turning } from "../../ui/Turning.tsx";
import { Page } from "../Frame.tsx";

/** A form with one field and one button. */
interface AskProps {
  label: string;
  hint?: string;
  error: string | undefined;
  isBusy: boolean;
  isCode?: boolean;
  action: string;
  onSubmit: (value: string) => void;
}

function Ask({ label, hint, error, isBusy, isCode = false, action, onSubmit }: AskProps) {
  const [value, setValue] = useState("");
  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(value.trim());
      }}
    >
      <Field
        label={label}
        hint={hint}
        error={error}
        isCode={isCode}
        {...(isCode
          ? { inputMode: "numeric", autoComplete: "one-time-code" }
          : { type: "email", autoComplete: "email" })}
        required
        value={value}
        onChange={({ target }) => setValue(target.value)}
      />
      <Button type="submit" disabled={isBusy}>
        {action}
        {isBusy ? <Turning /> : <ArrowRight aria-hidden />}
      </Button>
    </form>
  );
}

interface EmailProps {
  /** Where the code went. Undefined until it has been sent. */
  sentTo: string | undefined;
  error: string | undefined;
  isBusy: boolean;
  /** Why no new address can open now. */
  block: Block | undefined;
  onEmail: (email: string) => void;
  onCode: (code: string) => void;
  onRestart: () => void;
}

export const EmailSignInScreen = ({
  sentTo,
  error,
  isBusy,
  block,
  onEmail,
  onCode,
  onRestart,
}: EmailProps) =>
  sentTo ? (
    <Page title="Enter your code">
      <Ask
        key="code"
        label="Code"
        hint={`Sent to ${sentTo}`}
        isCode
        action="Continue"
        {...{ error, isBusy }}
        onSubmit={onCode}
      />
      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        <Button look="quiet" disabled={isBusy} onClick={() => onEmail(sentTo)}>
          Resend
        </Button>
        <Button look="quiet" disabled={isBusy} onClick={onRestart}>
          Change Email
        </Button>
      </div>
    </Page>
  ) : (
    <Page title="Sign in with your email">
      {block && (
        <Notice icon={Hourglass} title={block.title} className="mb-6">
          If you already have an address, sign in as usual.
        </Notice>
      )}
      <Ask key="email" label="Email" action="Send Code" {...{ error, isBusy }} onSubmit={onEmail} />
    </Page>
  );

/** Without a free place nobody can start, but whoever saved a key can still go on. */
export const DeviceSignInScreen = ({ block, onStart }: { block: Block | undefined; onStart: () => void }) => (
  <Page title="Try it with test money">
    <Points
      items={[
        [Waypoints, "Stellar testnet, where USDC is free"],
        [KeyRound, "Your key is made and kept in this browser"],
        [Trash2, "Clearing the browser deletes it"],
      ]}
    />
    <div className="mt-8 grid gap-2.5">
      <Button onClick={onStart} block={block}>
        Start
        <ArrowRight aria-hidden />
      </Button>
      <ButtonLink to="/app/signin/key" look="quiet">
        <KeyRound aria-hidden />I Have a Key
      </ButtonLink>
    </div>
  </Page>
);
