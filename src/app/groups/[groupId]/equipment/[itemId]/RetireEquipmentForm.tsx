"use client";

import { useActionState } from "react";
import { retireEquipment } from "../actions";

type Props = { groupId: string; itemId: string; name: string };

export function RetireEquipmentForm({ groupId, itemId, name }: Props) {
  const [state, formAction, pending] = useActionState(retireEquipment, null);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        // Retiring can't be undone, so ask first. Cancelling stops the form
        // from being sent.
        if (!window.confirm(`Retire ${name}? This can't be undone.`)) {
          event.preventDefault();
        }
      }}
      className="flex flex-col gap-1"
    >
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="itemId" value={itemId} />
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded border border-red-600 px-3 py-1 text-red-600 disabled:opacity-50"
      >
        {pending ? "Retiring…" : "Retire"}
      </button>
      {state?.ok === false && (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      )}
    </form>
  );
}
