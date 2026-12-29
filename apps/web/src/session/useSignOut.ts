import { useQueryClient } from "@tanstack/react-query";
import { showFailure } from "../wallet/failure.ts";
import { forgetNotes } from "../wallet/requests.ts";
import { useSignedIn } from "./session.ts";

/** Signs out, and forgets everything that was read for this person. */
export function useSignOut(): () => void {
  const { signOut } = useSignedIn();
  const client = useQueryClient();
  return () =>
    void signOut().then(() => {
      forgetNotes();
      client.clear();
    }, showFailure);
}
