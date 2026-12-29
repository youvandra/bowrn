import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type { DeviceSignIn } from "../../session/session.ts";
import { showFailure } from "../../wallet/failure.ts";
import { addressOf, problemOfKey, tidyKey } from "../../wallet/key.ts";
import { findAddress } from "../../wallet/wallet.ts";
import { ImportKeyScreen } from "../screens/ImportKey.tsx";

/** The key stays on this page until bowrn knows its address. Only the address is sent. */
export function ImportKeyPage({ signIn }: { signIn: DeviceSignIn }) {
  const [problem, setProblem] = useState<string>();
  const { mutate, isPending } = useMutation({
    mutationFn: async (key: string) => {
      if (!(await findAddress(addressOf(key)))) return "bowrn has no address for this key. It was not saved.";
      if (signIn.restore(key)) return undefined;
      return "Another window has started an address in this browser. Reload this page to see it.";
    },
    // Without a connection it should fail and say so, where it would otherwise wait.
    networkMode: "always",
    gcTime: 0,
    onSuccess: setProblem,
    onError: showFailure,
  });
  return (
    <ImportKeyScreen
      problem={problem}
      isBusy={isPending}
      onChange={() => setProblem(undefined)}
      onImport={(typed) => {
        const key = tidyKey(typed);
        const found = problemOfKey(key);
        setProblem(found);
        if (!found) mutate(key);
      }}
    />
  );
}
