import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, useId } from "react";

const CONTROL = "min-h-13 rounded-control border border-field bg-surface";

/** A small choice that belongs to the field beside it, so its name is only read aloud. */
export const Choice = ({
  label,
  options,
  ...select
}: {
  label: string;
  options: readonly (readonly [value: string, name: string])[];
} & SelectHTMLAttributes<HTMLSelectElement>) => (
  <select aria-label={label} {...select} className={`${CONTROL} px-3`}>
    {options.map(([value, name]) => (
      <option key={value} value={value}>
        {name}
      </option>
    ))}
  </select>
);

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  isCode?: boolean;
  /** Something that works on this field, beside it. */
  beside?: ReactNode;
}

export function Field({ label, hint, error, isCode = false, beside, ...input }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <div className="flex gap-2.5">
        <input
          id={id}
          {...input}
          aria-invalid={error !== undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          className={`${CONTROL} w-full min-w-0 flex-1 px-4 placeholder:text-ink-2 aria-invalid:border-danger aria-invalid:outline aria-invalid:outline-danger ${isCode ? "font-mono" : ""}`}
        />
        {beside}
      </div>
      {note && (
        <p id={`${id}-note`} className={`text-note ${error ? "text-danger" : "text-ink-2"}`}>
          {note}
        </p>
      )}
    </div>
  );
}
