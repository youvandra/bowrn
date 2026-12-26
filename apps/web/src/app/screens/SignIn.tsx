import { useState } from "react";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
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
      </Button>
    </form>
  );
}

interface EmailProps {
  /** Where the code went. Undefined until it has been sent. */
  sentTo: string | undefined;
  error: string | undefined;
  isBusy: boolean;
  notice?: string | undefined;
  onEmail: (email: string) => void;
  onCode: (code: string) => void;
  onRestart: () => void;
}

export const EmailSignInScreen = ({
  sentTo,
  error,
  isBusy,
  notice,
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
          Send Another
        </Button>
        <Button look="quiet" disabled={isBusy} onClick={onRestart}>
          Change Email
        </Button>
      </div>
    </Page>
  ) : (
    <Page title="Sign in with your email">
      {notice && <p className="mb-6 text-ink-2">{notice}</p>}
      <Ask key="email" label="Email" action="Send Code" {...{ error, isBusy }} onSubmit={onEmail} />
    </Page>
  );

export const DeviceSignInScreen = ({
  notice,
  onStart,
}: {
  notice?: string | undefined;
  onStart: () => void;
}) => (
  <Page title="Try it with test money">
    <p className="mb-6 text-ink-2">
      {notice ??
        "This makes a key in this browser, for the Stellar testnet only. Clearing the browser deletes it."}
    </p>
    <div className="grid">
      <Button onClick={onStart}>Start</Button>
    </div>
  </Page>
);
