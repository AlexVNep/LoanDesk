import mongoose, { type QueryFilter } from "mongoose";
import { notFound } from "next/navigation";
import { EQUIPMENT_PAGE_SIZE, type EquipmentQuery } from "@/lib/equipmentQuery";
import dbConnect from "@/lib/mongodb";
import {
  Equipment,
  type EquipmentFields,
  type EquipmentStatus,
} from "@/models/Equipment";
import type { Role } from "@/models/Membership";
import { User } from "@/models/User";

// Who may add, edit and retire a group's equipment, from the access rules in
// the epic. Viewers can only look. The actions and the pages both use this.
export const EQUIPMENT_EDITORS: readonly Role[] = ["owner", "member"];

export function canEditEquipment(role: Role): boolean {
  return EQUIPMENT_EDITORS.includes(role);
}

export type EquipmentSummary = { id: string; name: string };

// The group's active items, sorted by name.
export async function listActiveEquipment(
  groupId: string,
): Promise<EquipmentSummary[]> {
  await dbConnect();
  const items = await Equipment.find({ group: groupId, status: "active" })
    .select("name")
    // English sorting rules, so "apple" comes before "Banana". Without them
    // MongoDB puts every capital letter before every lowercase one.
    .collation({ locale: "en" })
    .sort({ name: 1 })
    .lean();

  return items.map((item) => ({ id: item._id.toString(), name: item.name }));
}

export type EquipmentListItem = {
  id: string;
  name: string;
  status: EquipmentStatus;
};

export type EquipmentSearchResult = {
  // The items on the page asked for: at most EQUIPMENT_PAGE_SIZE.
  items: EquipmentListItem[];
  // How many items match the search and the filter, on all pages.
  total: number;
};

// Puts a backslash before every character that means something in a
// regular expression, so the search is matched exactly as typed: "(" finds
// names containing "(", and ".*" finds names containing ".*", not every name.
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// One page of the group's items that match the search and the filter,
// sorted by name.
export async function searchEquipment(
  groupId: string,
  { q, status, page }: EquipmentQuery,
): Promise<EquipmentSearchResult> {
  // The group is always in the filter, as in every query on equipment.
  const filter: QueryFilter<EquipmentFields> = { group: groupId };
  if (status !== "all") filter.status = status;
  // Anywhere in the name ("ent" finds "Tent"), ignoring case ("i").
  if (q) filter.name = { $regex: escapeRegExp(q), $options: "i" };

  await dbConnect();
  // The count and the page don't depend on each other, so MongoDB works on
  // both at the same time.
  const [total, items] = await Promise.all([
    Equipment.countDocuments(filter),
    Equipment.find(filter)
      .select("name status")
      // English sorting rules, so "apple" comes before "Banana". Without
      // them MongoDB puts every capital letter before every lowercase one.
      .collation({ locale: "en" })
      // Then by id, so items with the same name always come in the same
      // order. Without it, MongoDB may order them differently for each page,
      // and an item could appear on two pages while another is skipped.
      .sort({ name: 1, _id: 1 })
      // Past the last page, this skips everything and the page is empty.
      .skip((page - 1) * EQUIPMENT_PAGE_SIZE)
      .limit(EQUIPMENT_PAGE_SIZE)
      .lean(),
  ]);

  return {
    items: items.map((item) => ({
      id: item._id.toString(),
      name: item.name,
      status: item.status,
    })),
    total,
  };
}

// Whether the group has any items at all, active or retired. When a search
// finds nothing, this tells "No items yet" apart from "No items match".
export async function groupHasEquipment(groupId: string): Promise<boolean> {
  await dbConnect();
  return (await Equipment.exists({ group: groupId })) !== null;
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
