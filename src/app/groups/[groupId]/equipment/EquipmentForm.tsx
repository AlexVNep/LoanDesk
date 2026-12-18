"use client";

import { useActionState } from "react";
import Field from "@/components/Field";
import { createEquipment, editEquipment } from "./actions";

type Props = {
  groupId: string;
  // To edit an item, what it says now. Without one, the form adds an item.
  item?: { id: string; name: string; description: string };
};

// The add and edit forms. They only come back when something went wrong:
// when the action works, it opens the item's page instead.
export function EquipmentForm({ groupId, item }: Props) {
  const [state, formAction, pending] = useActionState(
    item ? editEquipment : createEquipment,
    null,
  );
  const failure = state?.ok === false ? state : null;
  const descriptionError = failure?.fieldErrors?.description?.[0];

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="groupId" value={groupId} />
      {item && <input type="hidden" name="itemId" value={item.id} />}
      <Field
        name="name"
        label="Name"
        defaultValue={failure?.values.name ?? item?.name}
        error={failure?.fieldErrors?.name?.[0]}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="description" className="font-medium">
          Description (optional)
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          defaultValue={failure?.values.description ?? item?.description}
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
