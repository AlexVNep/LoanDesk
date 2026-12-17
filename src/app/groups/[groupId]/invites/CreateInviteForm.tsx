"use client";

import { useActionState } from "react";
import { createInvite } from "@/app/invites/actions";
import Field from "@/components/Field";

export function CreateInviteForm({ groupId }: { groupId: string }) {
  const [state, formAction, pending] = useActionState(createInvite, null);
  const failure = state?.ok === false ? state : null;
  const role = failure?.values.role ?? "member";
  const roleError = failure?.fieldErrors?.role?.[0];

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="groupId" value={groupId} />
      <Field
        name="email"
        label="Email"
        type="email"
        defaultValue={failure?.values.email}
        error={failure?.fieldErrors?.email?.[0]}
      />
      <fieldset className="flex flex-col gap-1">
        <legend className="font-medium">Role</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="role"
            value="member"
            defaultChecked={role === "member"}
          />
          Member
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="role"
            value="viewer"
            defaultChecked={role === "viewer"}
          />
          Viewer
        </label>
        {roleError && <p className="text-sm text-red-600">{roleError}</p>}
      </fieldset>
      {failure && !failure.fieldErrors && (
        <p role="alert" className="text-sm text-red-600">
          {failure.message}
        </p>
      )}
      {state?.ok && (
        <div role="status" className="flex flex-col gap-1">
          <label htmlFor="invite-link">
            Invite created. Send this link to the person you invited:
          </label>
          <input
            id="invite-link"
            readOnly
            value={state.data.link}
            className="rounded border border-zinc-400 px-3 py-2 font-mono text-sm"
          />
          <p className="text-sm text-zinc-600">
            It works once, for 7 days. You won&apos;t be able to see it again.
          </p>
        </div>
      )}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {pending ? "Creating…" : "Create invite"}
      </button>
    </form>
  );
}
