import Link from "next/link";

// Shown for a group that doesn't exist and for one you're not in. The words
// are the same for both, so the page doesn't reveal which it was.
export default function GroupNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <h1 className="text-2xl font-bold">Group not found</h1>
      <p>This group doesn&apos;t exist, or you&apos;re not a member of it.</p>
      <Link href="/groups" className="self-start text-blue-600 underline">
        Back to my groups
      </Link>
    </main>
  );
}
