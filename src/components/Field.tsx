import type { ComponentProps } from "react";

// Everything an <input> accepts, plus a label and an error message.
type FieldProps = ComponentProps<"input"> & {
  name: string;
  label: string;
  error?: string;
};

// A labelled input with its error message underneath. Any other props, such
// as autoComplete or what React Hook Form's register() returns, go on the
// input.
export default function Field({
  name,
  label,
  type = "text",
  error,
  ...inputProps
}: FieldProps) {
  const errorId = `${name}-error`;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="font-medium">
        {label}
      </label>
      <input
        {...inputProps}
        id={name}
        name={name}
        type={type}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="rounded border border-zinc-400 px-3 py-2"
      />
      {error && (
        <p id={errorId} className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
