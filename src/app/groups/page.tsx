import { Suspense } from "react";
import { SignOutButton } from "@/components/SignOutButton";
import { getCurrentUser } from "@/lib/session";

export default function GroupsPage() {
  return (
    <main>
      <h1 className="text-2xl font-bold mb-4">Groups</h1>
      <Suspense>
        <SignedInAs />
      </Suspense>
      <p>You are not in any groups yet.</p>
      <SignOutButton />
    </main>
  );
}

// Reads the session, so it can only run when a request comes in. The
// <Suspense> boundary above lets the rest of the page be built ahead of time.
async function SignedInAs() {
  const user = await getCurrentUser();
  return (
    <p>
      Signed in as {user.name} {user.email}
    </p>
  );
}
