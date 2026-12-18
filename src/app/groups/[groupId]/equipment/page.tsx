import Link from "next/link";
import { Suspense } from "react";
import {
  canEditEquipment,
  groupHasEquipment,
  searchEquipment,
} from "@/lib/equipment";
import { parseEquipmentQuery } from "@/lib/equipmentQuery";
import { requireMembership } from "@/lib/groups";
import { EquipmentSearch } from "./EquipmentSearch";

export default function EquipmentPage({
  params,
  searchParams,
}: PageProps<"/groups/[groupId]/equipment">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <EquipmentList params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function EquipmentList({
  params,
  searchParams,
}: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);
  const query = parseEquipmentQuery(await searchParams);
  const { items } = await searchEquipment(group.id, query);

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
          className="self-start rounded bg-blue-600 px-4 py-2 font-medium text-white"
        >
          Add an item
        </Link>
      )}
      <EquipmentSearch groupId={group.id} query={query} />
      {items.length === 0 ? (
        <EmptyList groupId={group.id} />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-2">
              <Link
                href={`/groups/${group.id}/equipment/${item.id}`}
                className="text-blue-600 underline"
              >
                {item.name}
              </Link>
              {item.status === "retired" && (
                <span className="text-sm text-zinc-600">Retired</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// What the list says when it has no items.
async function EmptyList({ groupId }: { groupId: string }) {
  if (await groupHasEquipment(groupId)) {
    return <p>No items match your search.</p>;
  }
  return <p>No items yet.</p>;
}
