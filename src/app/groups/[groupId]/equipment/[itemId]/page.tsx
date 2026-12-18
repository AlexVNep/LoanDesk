import Link from "next/link";
import { Suspense } from "react";
import { canEditEquipment, requireEquipment } from "@/lib/equipment";
import { requireMembership } from "@/lib/groups";
import { RetireEquipmentForm } from "./RetireEquipmentForm";

export default function ItemPage({
  params,
}: PageProps<"/groups/[groupId]/equipment/[itemId]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <Item params={params} />
      </Suspense>
    </main>
  );
}

async function Item({
  params,
}: {
  params: Promise<{ groupId: string; itemId: string }>;
}) {
  const { groupId, itemId } = await params;
  const { group, role } = await requireMembership(groupId);
  // Looked up in the group from the membership check, not the one in the
  // URL, so another group's item gives the not-found page.
  const item = await requireEquipment(group.id, itemId);
  const retired = item.status === "retired";

  return (
    <>
      <Link
        href={`/groups/${groupId}/equipment`}
        className="self-start text-blue-600 underline"
      >
        Equipment
      </Link>
      <h1 className="text-2xl font-bold">{item.name}</h1>
      <p>Status: {retired ? "Retired" : "Active"}</p>
      {item.description && <p>Description: {item.description}</p>}
      <p className="text-sm text-zinc-600">
        Added by {item.createdBy} on{" "}
        <time dateTime={item.createdAt.toISOString()}>
          {item.createdAt.toLocaleDateString("en-GB", { dateStyle: "long" })}
        </time>
      </p>
      {canEditEquipment(role) && !retired && (
        <div className="flex items-start gap-4">
          <Link
            href={`/groups/${group.id}/equipment/${item.id}/edit`}
            className="rounded border border-zinc-400 px-3 py-1"
          >
            Edit
          </Link>
          <RetireEquipmentForm
            groupId={group.id}
            itemId={item.id}
            name={item.name}
          />
        </div>
      )}
    </>
  );
}
