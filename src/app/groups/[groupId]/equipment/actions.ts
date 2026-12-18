"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type ActionResult, groupAction, Refused } from "@/lib/actions";
import { EQUIPMENT_EDITORS, findEquipment } from "@/lib/equipment";
import { equipmentFormSchema } from "@/lib/equipmentForm";
import { Equipment } from "@/models/Equipment";

function itemNotFound(): Refused {
  return new Refused("rejected", "ITEM_NOT_FOUND", "This item doesn't exist.");
}

// Changes one of the group's items, but only while it's active: MongoDB
// checks and changes it in one step. Another request may retire the item
// after this one has read it. Then nothing changes, and this returns false.
async function changeIfActive(
  groupId: string,
  itemId: string,
  changes: { name: string; description: string } | { status: "retired" },
): Promise<boolean> {
  const { matchedCount } = await Equipment.updateOne(
    { _id: itemId, group: groupId, status: "active" },
    { $set: changes },
  );
  return matchedCount === 1;
}

export type EquipmentFormState = ActionResult<{
  groupId: string;
  itemId: string;
}> | null;

// Adding an item

const create = groupAction({
  name: "equipment.create",
  roles: EQUIPMENT_EDITORS,
  schema: equipmentFormSchema,
  run: async ({ name, description }, { user, group, setTarget }) => {
    // The group comes from the membership check, and the creator from the
    // session. Nothing but the name and the description come from the form.
    const item = await Equipment.create({
      group: group.id,
      name,
      description,
      createdBy: user.id,
    });
    const itemId = item._id.toString();
    setTarget("equipment", itemId);
    return { groupId: group.id, itemId };
  },
});

// On success it opens the new item's page. redirect() happens here, after
// the wrapper has written the audit event, as in createGroup.
export async function createEquipment(
  previous: EquipmentFormState,
  formData: FormData,
): Promise<EquipmentFormState> {
  const result = await create(previous, formData);
  if (result.ok) {
    redirect(`/groups/${result.data.groupId}/equipment/${result.data.itemId}`);
  }
  return result;
}

// Editing an item
const edit = groupAction({
  name: "equipment.edit",
  roles: EQUIPMENT_EDITORS,
  // Which item, plus the form's two fields. Anything else the form sends,
  // such as a group or a status, is dropped here.
  schema: equipmentFormSchema.extend({ itemId: z.string() }),
  run: async ({ itemId, name, description }, { group, setTarget }) => {
    const item = await findEquipment(group.id, itemId);
    if (!item) throw itemNotFound();
    setTarget("equipment", item.id);

    if (!(await changeIfActive(group.id, item.id, { name, description }))) {
      throw new Refused(
        "rejected",
        "ITEM_RETIRED",
        "Retired items can't be edited.",
      );
    }
    return { groupId: group.id, itemId: item.id };
  },
});

export async function editEquipment(
  previous: EquipmentFormState,
  formData: FormData,
): Promise<EquipmentFormState> {
  const result = await edit(previous, formData);
  if (result.ok) {
    redirect(`/groups/${result.data.groupId}/equipment/${result.data.itemId}`);
  }
  return result;
}

// Retiring an item
const retire = groupAction({
  name: "equipment.retire",
  roles: EQUIPMENT_EDITORS,
  schema: z.object({ itemId: z.string() }),
  run: async ({ itemId }, { group, setTarget }) => {
    const item = await findEquipment(group.id, itemId);
    if (!item) throw itemNotFound();
    setTarget("equipment", item.id);

    if (!(await changeIfActive(group.id, item.id, { status: "retired" }))) {
      throw new Refused(
        "rejected",
        "ALREADY_RETIRED",
        "This item is already retired.",
      );
    }
    return { itemId: item.id };
  },
});

export type RetireEquipmentState = ActionResult<{ itemId: string }> | null;

export async function retireEquipment(
  previous: RetireEquipmentState,
  formData: FormData,
): Promise<RetireEquipmentState> {
  const result = await retire(previous, formData);
  if (result.ok) refresh();
  return result;
}
