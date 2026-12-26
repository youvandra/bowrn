import type { ReactNode } from "react";
import { Notice } from "../ui/Notice.tsx";
import { stayingFailure } from "./failure.ts";

/** A failure that needs something else first, beside the button that ran into it. */
export function FailureNotice({ error, action }: { error: unknown; action?: ReactNode }) {
  const failure = stayingFailure(error);
  return failure ? (
    <Notice title={failure.title} action={action}>
      {failure.text}
    </Notice>
  ) : null;
}
