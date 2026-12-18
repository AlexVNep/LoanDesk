import mongoose from "mongoose";
import { notFound } from "next/navigation";
import dbConnect from "@/lib/mongodb";
import { Equipment, type EquipmentStatus } from "@/models/Equipment";
import type { Role } from "@/models/Membership";
import { User } from "@/models/User";

// Who may add, edit and retire a group's equipment, from the access rules in
// the epic. Viewers can only look. The actions and the pages both use this.
export const EQUIPMENT_EDITORS: readonly Role[] = ["owner", "member"];

export function canEditEquipment(role: Role): boolean {
  return EQUIPMENT_EDITORS.includes(role);
}

export type EquipmentSummary = { id: string; name: string };

// The groups active items, sorted by name.
export async function listActiveEquipment(
  groupId: string,
): Promise<EquipmentSummary[]> {
  await dbConnect();
  const items = await Equipment.find({ group: groupId, status: "active" })
    .select("name")
    // English sorting rules, so "apple" comes before "Banana". Without them
    // MongoDB pusts every capital letter before every lowercase one.
    .collation({ locale: "en" })
    .sort({ name: 1 })
    .lean();

  return items.map((item) => ({ id: item._id.toString(), name: item.name }));
}

export type EquipmentItem = {
  id: string;
  name: string;
  description: string;
  status: EquipmentStatus;
  // The name of the person who added it
  createdBy: string;
  createdAt: Date;
};

// One of the group's items, or null if the group has no item with that id.
// The group is part of the query, so an item in another group gives null
// too, as if it didn't exist: knowing an item's id isn't enough to see it.
export async function findEquipment(
  groupId: string,
  itemId: string,
): Promise<EquipmentItem | null> {
  // The id comes from the URL or a form, so it can be anything. Mongoose
  // would throw on one that isn't an ObjectId, so treat that as "no item".
  if (!mongoose.isObjectIdOrHexString(itemId)) return null;

  await dbConnect();
  const item = await Equipment.findOne({ _id: itemId, group: groupId })
    .select("name description status createdBy createdAt")
    .populate<{ createdBy: { name: string } | null }>({
      path: "createdBy",
      select: "name",
      model: User,
    })
    .lean();
  if (!item) {
    return null;
  }

  return {
    id: item._id.toString(),
    name: item.name,
    description: item.description,
    status: item.status,
    createdBy: item.createdBy?.name ?? "Unknown",
    createdAt: item.createdAt,
  };
}

// For the item pages, after requireMembership(): the item, or the not-found
// page if the group has no item with that id.
export async function requireEquipment(
  groupId: string,
  itemId: string,
): Promise<EquipmentItem> {
  const item = await findEquipment(groupId, itemId);
  if (!item) notFound();
  return item;
}
