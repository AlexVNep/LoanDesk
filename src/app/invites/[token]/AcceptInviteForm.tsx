"use client";

import { useActionState } from "react";
import { acceptInvite } from "../actions";

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(acceptInvite, null);

  // acceptInvite only comes back when something went wrong. When it works,
  // it opens the group's page instead.
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      {state?.ok === false && (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {pending ? "Joining…" : "Accept invite"}
      </button>
    </form>
  );
}
