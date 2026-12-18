import Link from "next/link";
import { Suspense } from "react";
import { canEditEquipment, requireEquipment } from "@/lib/equipment";
import { requireMembership } from "@/lib/groups";
import { EquipmentForm } from "../../EquipmentForm";

export default function EditItemPage({
  params,
}: PageProps<"/groups/[groupId]/equipment/[itemId]/edit">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <EditItem params={params} />
      </Suspense>
    </main>
  );
}

async function EditItem({
  params,
}: {
  params: Promise<{ groupId: string; itemId: string }>;
}) {
  const { groupId, itemId } = await params;
  const { group, role } = await requireMembership(groupId);
  const item = await requireEquipment(group.id, itemId);

  let content;
  if (!canEditEquipment(role)) {
    content = (
      <p>Viewers can see the equipment, but can&apos;t add or change it.</p>
    );
  } else if (item.status === "retired") {
    content = <p>Retired items can&apos;t be edited.</p>;
  } else {
    // Only what the form shows. The rest of the item stays on the server.
    content = (
      <EquipmentForm
        groupId={group.id}
        item={{
          id: item.id,
          name: item.name,
          description: item.description,
        }}
      />
    );
  }

  return (
    <>
      <Link
        href={`/groups/${group.id}/equipment/${item.id}`}
        className="self-start text-blue-600 underline"
      >
        {item.name}
      </Link>
      <h1 className="text-2xl font-bold">Edit item</h1>
      {content}
    </>
  );
}
