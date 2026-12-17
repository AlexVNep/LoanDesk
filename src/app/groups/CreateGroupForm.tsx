"use client";

import { useActionState } from "react";
import Field from "@/components/Field";
import { createGroup } from "./actions";

export function CreateGroupForm() {
  const [state, formAction, pending] = useActionState(createGroup, null);
  // createGroup only comes back when something went wrong. When it works,
  // it opens the new group's page instead.
  const failure = state?.ok === false ? state : null;

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <Field
        name="name"
        label="Group name"
        defaultValue={failure?.values.name}
        error={failure?.fieldErrors?.name?.[0]}
      />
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
        {pending ? "Creating…" : "Create group"}
      </button>
    </form>
  );
}
