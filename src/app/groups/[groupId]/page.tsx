import Link from "next/link";
import { Suspense } from "react";
import { requireMembership } from "@/lib/groups";

export default function GroupPage({ params }: PageProps<"/groups/[groupId]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Link href="/groups" className="self-start text-blue-600 underline">
        My groups
      </Link>
      <Suspense fallback={<p>Loading…</p>}>
        <GroupHome params={params} />
      </Suspense>
    </main>
  );
}

// The group id comes from the URL and the user from the session, so this
// part can only run when a request comes in.
async function GroupHome({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);

  return (
    <>
      <h1 className="text-2xl font-bold">{group.name}</h1>
      <p>Your role: {role}</p>
      <Link
        href={`/groups/${group.id}/equipment`}
        className="self-start text-blue-600 underline"
      >
        Equipment
      </Link>
      {role === "owner" && (
        <Link
          href={`/groups/${group.id}/invites`}
          className="self-start text-blue-600 underline"
        >
          Invites
        </Link>
      )}
    </>
  );
}
