import { useMutation } from "@tanstack/react-query";
import { MailCheck } from "lucide-react";
import { useState } from "react";
import type { DeviceSignIn, EmailSignIn } from "../../session/session.ts";
import type { Block } from "../../ui/Button.tsx";
import { toast } from "../../ui/toast.ts";
import { PLACES } from "../../wallet/failure.ts";
import { useOpenings } from "../../wallet/wallet.ts";
import { DeviceSignInScreen, EmailSignInScreen } from "../screens/SignIn.tsx";

export function SignInPage({ signIn }: { signIn: EmailSignIn | DeviceSignIn }) {
  // Asked before an email is typed, so nobody signs in for an address that cannot open.
  const { data } = useOpenings();
  const block = data && PLACES[data];
  return signIn.by === "email" ? (
    <ByEmail signIn={signIn} block={block} />
  ) : (
    <DeviceSignInScreen block={block} onStart={signIn.start} />
  );
}

const OFFLINE = "You’re offline. Check your connection and try again.";

function ByEmail({ signIn, block }: { signIn: EmailSignIn; block: Block | undefined }) {
  const [sentTo, setSentTo] = useState<string>();
  const email = useMutation({
    mutationFn: signIn.sendCode,
    onSuccess: (_, to) => {
      code.reset();
      // The first one opens the next page. A second one changes nothing that can be seen.
      if (sentTo)
        toast.show({ tone: "good", icon: MailCheck, title: "New code sent", text: "Use the newest email." });
      setSentTo(to);
    },
  });
  const code = useMutation({ mutationFn: signIn.confirm });
  const codeError = code.isError && "That code is wrong or has expired. Use the newest email.";
  const emailError = email.isError && "The email could not be sent. Check the address and try again.";
  const error = codeError || emailError || undefined;
  return (
    <EmailSignInScreen
      sentTo={sentTo}
      block={block}
      isBusy={email.isPending || code.isPending}
      error={error && !navigator.onLine ? OFFLINE : error}
      onEmail={(to) => email.mutate(to)}
      onCode={(typed) => code.mutate(typed)}
      onRestart={() => {
        code.reset();
        setSentTo(undefined);
      }}
    />
  );
}
