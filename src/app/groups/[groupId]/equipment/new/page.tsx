import Link from "next/link";
import { Suspense } from "react";
import { canEditEquipment } from "@/lib/equipment";
import { requireMembership } from "@/lib/groups";
import { EquipmentForm } from "../EquipmentForm";

export default function NewItemPage({
  params,
}: PageProps<"/groups/[groupId]/equipment/new">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense>
        <NewItem params={params} />
      </Suspense>
    </main>
  );
}

async function NewItem({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);

  return (
    <>
      <Link
        href={`/groups/${group.id}/equipment`}
        className="self-start text-blue-600 underline"
      >
        Equipment
      </Link>
      <h1 className="text-2xl font-bold">Add an item</h1>
      {canEditEquipment(role) ? (
        <EquipmentForm groupId={group.id} />
      ) : (
        <p>Viewers can see the equipment, but can&apos;t add or change it.</p>
      )}
    </>
  );
}
