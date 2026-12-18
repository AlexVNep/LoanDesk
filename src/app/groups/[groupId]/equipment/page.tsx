import Link from "next/link";
import { Suspense } from "react";
import { canEditEquipment, listActiveEquipment } from "@/lib/equipment";
import { requireMembership } from "@/lib/groups";

export default function EquipmentPage({
  params,
}: PageProps<"/groups/[groupId]/equipment">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <EquipmentList params={params} />
      </Suspense>
    </main>
  );
}

async function EquipmentList({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);
  const items = await listActiveEquipment(group.id);

  return (
    <>
      <Link
        href={`/groups/${group.id}`}
        className="self-start text-blue-600 underline"
      >
        {group.name}
      </Link>
      <h1 className="text-2xl font-bold">Equipment</h1>
      {canEditEquipment(role) && (
        <Link
          href={`/groups/${group.id}/equipment/new`}
          className="self-start rounded bg-blue-600 text-white px-4 py-2 font-medium"
        >
          Add an item
        </Link>
      )}
      {items.length === 0 ? (
        <p>No equipment found.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/groups/${group.id}/equipment/${item.id}`}
                className="text-blue-600 underline"
              >
                {item.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
