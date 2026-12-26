import { type InputHTMLAttributes, type SelectHTMLAttributes, useId } from "react";

export const Choice = ({
  label,
  options,
  ...select
}: {
  label: string;
  options: readonly (readonly [value: string, name: string])[];
} & SelectHTMLAttributes<HTMLSelectElement>) => {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <select
        id={id}
        {...select}
        className="min-h-13 w-full rounded-control border border-field bg-surface px-3"
      >
        {options.map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
};

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
  isCode?: boolean;
}

export function Field({ label, hint, error, isCode = false, ...input }: FieldProps) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        {...input}
        aria-invalid={error !== undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className={`min-h-13 w-full rounded-control border border-field bg-surface px-4 placeholder:text-ink-2 aria-invalid:border-2 aria-invalid:border-danger ${isCode ? "font-mono" : ""}`}
      />
      {note && (
        <p id={`${id}-note`} className={`text-note ${error ? "text-danger" : "text-ink-2"}`}>
          {note}
        </p>
      )}
    </div>
  );
}
