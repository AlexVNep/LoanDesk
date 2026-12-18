"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { startTransition, useActionState, useMemo } from "react";
import { type FieldErrors, useForm } from "react-hook-form";
import type { z } from "zod";
import Field from "@/components/Field";
import { equipmentFormSchema } from "@/lib/equipmentForm";
import {
  createEquipment,
  editEquipment,
  type EquipmentFormState,
} from "./actions";

type Props = {
  groupId: string;
  // To edit an item, what it says now. Without one, the form adds an item.
  item?: { id: string; name: string; description: string };
};

type EquipmentFormValues = z.input<typeof equipmentFormSchema>;

// The add and edit forms. They check each field in the browser with the
// same rules as the server, and send the form only when every field passes.
// The server still checks it: anyone can send a request without this page.
export function EquipmentForm({ groupId, item }: Props) {
  const [state, formAction, pending] = useActionState(
    item ? editEquipment : createEquipment,
    null,
  );
  const failure = state?.ok === false ? state : null;

  // Made again only when the server sends a new answer. React Hook Form
  // shows these errors each time it gets a new object.
  const serverErrors = useMemo(() => toFormErrors(state), [state]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(equipmentFormSchema),
    // Check a field when the user leaves it, then again as they type.
    mode: "onTouched",
    errors: serverErrors,
  });
  const descriptionError = errors.description?.message;

  return (
    <form
      action={formAction}
      noValidate
      onSubmit={(event) => {
        const form = event.currentTarget;
        // handleSubmit() stops the browser sending the form and checks every
        // field. Only if they all pass does it call the function below.
        handleSubmit(() => {
          startTransition(() => formAction(new FormData(form)));
        })(event);
      }}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="groupId" value={groupId} />
      {item && <input type="hidden" name="itemId" value={item.id} />}
      <Field
        label="Name"
        defaultValue={item?.name}
        error={errors.name?.message}
        {...register("name")}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="description" className="font-medium">
          Description (optional)
        </label>
        <textarea
          id="description"
          rows={4}
          defaultValue={item?.description}
          {...register("description")}
          aria-invalid={descriptionError ? true : undefined}
          aria-describedby={descriptionError ? "description-error" : undefined}
          className="rounded border border-zinc-400 px-3 py-2"
        />
        {descriptionError && (
          <p id="description-error" className="text-sm text-red-600">
            {descriptionError}
          </p>
        )}
      </div>
      {failure && !failure.fieldErrors && (
        <p role="alert" className="text-sm text-red-600">
          {failure.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {pending ? "Saving…" : item ? "Save changes" : "Add item"}
      </button>
    </form>
  );
}

// The server's field errors in React Hook Form's shape: the first message
// for each field.
function toFormErrors(
  state: EquipmentFormState,
): FieldErrors<EquipmentFormValues> | undefined {
  if (state?.ok !== false || !state.fieldErrors) return undefined;
  const errors: FieldErrors<EquipmentFormValues> = {};
  for (const field of ["name", "description"] as const) {
    const message = state.fieldErrors[field]?.[0];
    if (message) errors[field] = { type: "server", message };
  }
  return errors;
}
