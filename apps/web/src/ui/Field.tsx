import { CircleAlert } from "lucide-react";
import { type InputHTMLAttributes, type ReactNode, useId } from "react";

/** How everything looks that is filled in or chosen. */
export const CONTROL = "min-h-13 rounded-control border border-field bg-surface";
const WHOLE = "whitespace-pre-wrap break-all py-3";

interface FieldProps extends InputHTMLAttributes<HTMLInputElement | HTMLTextAreaElement> {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  isCode?: boolean;
  /** Grows with its text, so all of an address can be seen. It is still one line: Enter sends the form. */
  isWhole?: boolean;
  /** Something that works on this field, beside it. */
  beside?: ReactNode;
}

export function Field({ label, hint, error, isCode = false, isWhole = false, beside, ...input }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  const look = `${CONTROL} w-full min-w-0 px-4 placeholder:text-ink-2 aria-invalid:border-danger aria-invalid:outline aria-invalid:outline-danger ${isCode ? "font-mono" : ""}`;
  const control = {
    id,
    ...input,
    "aria-invalid": error !== undefined,
    "aria-describedby": note ? `${id}-note` : undefined,
  };
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <div className="flex items-start gap-2.5">
        {isWhole ? (
          <span className="grid min-w-0 flex-1 *:col-start-1 *:row-start-1">
            {/* The same text, unseen, gives the field its height in every browser. */}
            <span aria-hidden className={`${look} ${WHOLE} invisible`}>
              {`${input.value} `}
            </span>
            <textarea
              {...control}
              rows={1}
              className={`${look} ${WHOLE} resize-none overflow-hidden`}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }}
            />
          </span>
        ) : (
          <input {...control} className={`${look} flex-1`} />
        )}
        {beside}
      </div>
      {note && (
        <p
          key={note}
          id={`${id}-note`}
          role={error ? "alert" : undefined}
          className={`flex gap-1.5 text-note ${error ? "appear text-danger" : "text-ink-2"}`}
        >
          {error && <CircleAlert className="mt-px size-4.5 shrink-0" aria-hidden />}
          {note}
        </p>
      )}
    </div>
  );
}
