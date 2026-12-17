"use client";

import { useActionState } from "react";
import { revokeInvite } from "@/app/invites/actions";

type Props = { groupId: string; inviteId: string; email: string };

export function RevokeInviteForm({ groupId, inviteId, email }: Props) {
  const [state, formAction, pending] = useActionState(revokeInvite, null);

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="inviteId" value={inviteId} />
      <button
        type="submit"
        disabled={pending}
        aria-label={`Revoke the invite for ${email}`}
        className="rounded border border-red-600 px-3 py-1 text-sm text-red-600 disabled:opacity-50"
      >
        {pending ? "Revoking…" : "Revoke"}
      </button>
      {state?.ok === false && (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      )}
    </form>
  );
}
