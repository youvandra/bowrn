import { type ReactNode, useState } from "react";
import { Box } from "../../ui/Box.tsx";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Field.tsx";
import { Logo } from "../../ui/Logo.tsx";

const Frame = ({ title, children }: { title: string; children: ReactNode }) => (
  <>
    <Box state="waiting" className="aspect-[5/3] w-full md:rounded-card" />
    <div className="grid gap-5 px-5 pt-6 pb-6">
      <Logo />
      <h1 className="text-title">{title}</h1>
      {children}
    </div>
  </>
);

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
    <Frame title="Enter the code from your email.">
      <Ask
        key="code"
        label="Code"
        hint={`Sent to ${sentTo}`}
        isCode
        action="Continue"
        {...{ error, isBusy }}
        onSubmit={onCode}
      />
      <div className="grid grid-cols-2 gap-2.5">
        <Button look="quiet" disabled={isBusy} onClick={() => onEmail(sentTo)}>
          Send Another
        </Button>
        <Button look="quiet" disabled={isBusy} onClick={onRestart}>
          Change Email
        </Button>
      </div>
    </Frame>
  ) : (
    <Frame title="Your address starts with your email.">
      {notice && <p className="text-ink-2">{notice}</p>}
      <Ask key="email" label="Email" action="Send Code" {...{ error, isBusy }} onSubmit={onEmail} />
    </Frame>
  );

export const DeviceSignInScreen = ({
  notice,
  onStart,
}: {
  notice?: string | undefined;
  onStart: () => void;
}) => (
  <Frame title="Try it with test money.">
    <p className="text-ink-2">
      {notice ??
        "This makes a key in this browser, for the Stellar testnet only. Clearing the browser deletes it."}
    </p>
    <Button onClick={onStart}>Start</Button>
  </Frame>
);
