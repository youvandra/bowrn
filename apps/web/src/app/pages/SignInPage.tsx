import type { Openings } from "@bowrn/sdk";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { DeviceSignIn, EmailSignIn } from "../../session/session.ts";
import { createBowrn } from "../../wallet/wallet.ts";
import { DeviceSignInScreen, EmailSignInScreen } from "../screens/SignIn.tsx";

const NOTICES: Record<Openings, string | undefined> = {
  accepting: undefined,
  full: "Every place for a new address is taken right now. If you already have one, sign in as usual.",
  paused: "New addresses are paused for now. If you already have one, sign in as usual.",
};

export function SignInPage({ signIn }: { signIn: EmailSignIn | DeviceSignIn }) {
  // Asked before an email is typed, so nobody signs in for an address that cannot open.
  const { data } = useQuery({ queryKey: ["openings"], queryFn: () => createBowrn().openings() });
  const notice = data && NOTICES[data];
  return signIn.by === "email" ? (
    <ByEmail signIn={signIn} notice={notice} />
  ) : (
    <DeviceSignInScreen notice={notice} onStart={signIn.start} />
  );
}

function ByEmail({ signIn, notice }: { signIn: EmailSignIn; notice: string | undefined }) {
  const [sentTo, setSentTo] = useState<string>();
  const email = useMutation({
    mutationFn: signIn.sendCode,
    onSuccess: (_, to) => {
      code.reset();
      setSentTo(to);
    },
  });
  const code = useMutation({ mutationFn: signIn.confirm });
  const codeError =
    code.isError && "That code is wrong or has expired. Use the newest email, or send another.";
  const emailError = email.isError && "The email could not be sent. Check the address and try again.";
  return (
    <EmailSignInScreen
      sentTo={sentTo}
      notice={notice}
      isBusy={email.isPending || code.isPending}
      error={codeError || emailError || undefined}
      onEmail={(to) => email.mutate(to)}
      onCode={(typed) => code.mutate(typed)}
      onRestart={() => {
        code.reset();
        setSentTo(undefined);
      }}
    />
  );
}
