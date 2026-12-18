import Link from "next/link";

// Shown for an item that doesn't exist, for one in another group, and for
// any item in a group you're not in. The words are the same for all three,
// so the page doesn't reveal which it was.
export default function ItemNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <h1 className="text-2xl font-bold">Item not found</h1>
      <p>
        This item doesn&apos;t exist, or you&apos;re not a member of its group.
      </p>
      <Link href="/groups" className="self-start text-blue-600 underline">
        Back to my groups
      </Link>
    </main>
  );
}
