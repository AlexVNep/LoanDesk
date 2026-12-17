import Link from "next/link";
import { Suspense } from "react";
import {
  findInviteByToken,
  INVITE_PROBLEMS,
  UNKNOWN_INVITE,
} from "@/lib/invites";
import { getCurrentUser } from "@/lib/session";
import { AcceptInviteForm } from "./AcceptInviteForm";

export default function InvitePage({ params }: PageProps<"/invites/[token]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <InviteDetails params={params} />
      </Suspense>
    </main>
  );
}

async function InviteDetails({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  // The proxy sends signed-out visitors to sign in and then back here, so
  // there's always a user by now.
  const user = await getCurrentUser();
  const invite = await findInviteByToken(token);

  if (!invite) return <Problem message={UNKNOWN_INVITE.message} />;
  if (invite.state !== "pending") {
    return <Problem message={INVITE_PROBLEMS[invite.state].message} />;
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Join {invite.groupName}</h1>
      <p>
        You&apos;ve been invited to join {invite.groupName} as a {invite.role}.
      </p>
      <p className="text-sm text-zinc-600">
        You&apos;re signed in as {user.email}.
      </p>
      <AcceptInviteForm token={token} />
    </>
  );
}

// An invite that can't be accepted. The page says why, and nothing about
// the group.
function Problem({ message }: { message: string }) {
  return (
    <>
      <h1 className="text-2xl font-bold">Invite</h1>
      <p>{message}</p>
      <Link href="/groups" className="self-start text-blue-600 underline">
        My groups
      </Link>
    </>
  );
}
