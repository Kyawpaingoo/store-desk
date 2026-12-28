import type { Ref } from "react";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "./form-field";

interface NoteFieldProps {
  ref: Ref<HTMLTextAreaElement>;
  label: string;
  isRequired: boolean;
  isReadOnly: boolean;
  value: string;
  error: string | undefined;
  onChange: (text: string) => void;
}

export function NoteField({
  ref,
  label,
  isRequired,
  isReadOnly,
  value,
  error,
  onChange,
}: NoteFieldProps) {
  return (
    <FormField label={label} error={error}>
      {(field) => (
        <Textarea
          ref={ref}
          className="max-h-40"
          autoComplete="off"
          aria-required={isRequired}
          readOnly={isReadOnly}
          value={value}
          onChange={({ target }) => onChange(target.value)}
          {...field}
        />
      )}
    </FormField>
  );
}
