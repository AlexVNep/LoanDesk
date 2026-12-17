import Link from "next/link";
import { Suspense } from "react";
import { requireMembership } from "@/lib/groups";
import { listPendingInvites } from "@/lib/invites";
import { CreateInviteForm } from "./CreateInviteForm";
import { RevokeInviteForm } from "./RevokeInviteForm";

export default function InvitesPage({
  params,
}: PageProps<"/groups/[groupId]/invites">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <Invites params={params} />
      </Suspense>
    </main>
  );
}

async function Invites({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);

  const backLink = (
    <Link
      href={`/groups/${group.id}`}
      className="self-start text-blue-600 underline"
    >
      {group.name}
    </Link>
  );

  // Hiding the link on the group page isn't enough: anyone can type this
  // address. So the page checks the role itself, on the server.
  if (role !== "owner") {
    return (
      <>
        {backLink}
        <h1 className="text-2xl font-bold">Invites</h1>
        <p>Only the group&apos;s owners can see and send invites.</p>
      </>
    );
  }

  const invites = await listPendingInvites(group.id);

  return (
    <>
      {backLink}
      <h1 className="text-2xl font-bold">Invites</h1>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">Invite someone</h2>
        <CreateInviteForm groupId={group.id} />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">Pending invites</h2>
        {invites.length === 0 ? (
          <p>No pending invites.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {invites.map((invite) => (
              <li
                key={invite.id}
                className="flex items-start justify-between gap-4"
              >
                <div>
                  <p className="font-medium">{invite.email}</p>
                  <p className="text-sm text-zinc-600">
                    {invite.role}, invited by {invite.invitedBy}, expires{" "}
                    <time dateTime={invite.expiresAt.toISOString()}>
                      {invite.expiresAt.toLocaleString("en-GB", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </time>
                  </p>
                </div>
                <RevokeInviteForm
                  groupId={group.id}
                  inviteId={invite.id}
                  email={invite.email}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
