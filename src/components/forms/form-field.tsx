import { useId, type ComponentProps, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface FieldShellProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  /** Receives what connects the input to its label, hint and error. */
  children: (input: {
    id: string;
    "aria-invalid": boolean;
    "aria-describedby": string;
  }) => ReactNode;
}

export function FormField({ label, hint, error, children }: FieldShellProps) {
  const id = useId();

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        "aria-invalid": error !== undefined,
        "aria-describedby": `${id}-hint ${id}-error`,
      })}
      <p
        id={`${id}-hint`}
        className="text-xs text-muted-foreground empty:hidden"
      >
        {hint}
      </p>
      <p id={`${id}-error`} className="text-xs text-destructive empty:hidden">
        {error}
      </p>
    </div>
  );
}

type TextFieldProps = Omit<FieldShellProps, "children"> &
  Omit<ComponentProps<typeof Input>, "id" | "children">;

export function TextField({ label, hint, error, ...input }: TextFieldProps) {
  return (
    <FormField label={label} hint={hint} error={error}>
      {(field) => <Input autoComplete="off" {...input} {...field} />}
    </FormField>
  );
}
