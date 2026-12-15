import Link from "next/link";
import { Suspense } from "react";
import { SignOutButton } from "@/components/SignOutButton";
import { listGroupsFor } from "@/lib/groups";
import { getCurrentUser } from "@/lib/session";
import { CreateGroupForm } from "./CreateGroupForm";

export default function GroupsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <h1 className="text-2xl font-bold">My groups</h1>
      <Suspense fallback={<p>Loading your groups…</p>}>
        <MyGroups />
      </Suspense>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">Create a group</h2>
        <CreateGroupForm />
      </section>
      <SignOutButton />
    </main>
  );
}

// Reads the session, so it can only run when a request comes in. The
// <Suspense> boundary above lets the rest of the page be built ahead of time.
async function MyGroups() {
  const user = await getCurrentUser();
  const groups = await listGroupsFor(user.id);

  return (
    <>
      <p>
        Signed in as {user.name} ({user.email}).
      </p>
      {groups.length === 0 ? (
        <p>You&apos;re not in any groups yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {groups.map((group) => (
            <li key={group.id}>
              <Link
                href={`/groups/${group.id}`}
                className="text-blue-600 underline"
              >
                {group.name}
              </Link>{" "}
              <span className="text-sm text-zinc-600">({group.role})</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
