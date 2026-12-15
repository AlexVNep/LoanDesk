import mongoose, { type Types } from "mongoose";
import { notFound } from "next/navigation";
import dbConnect from "@/lib/mongodb";
import { getCurrentUser } from "@/lib/session";
import { Group } from "@/models/Group";
import { Membership, type Role } from "@/models/Membership";

// What populate() puts in a membership's `group` field: the group's id and
// name, or null if the group no longer exists.
type PopulatedGroup = { group: { _id: Types.ObjectId; name: string } | null };

export type MyGroup = { id: string; name: string; role: Role };

export type GroupMembership = {
  group: { id: string; name: string };
  role: Role;
};

// Every group the user belongs to, with their role in each, sorted by name.
export async function listGroupsFor(userId: string): Promise<MyGroup[]> {
  await dbConnect();
  const memberships = await Membership.find({ user: userId })
    .populate<PopulatedGroup>({ path: "group", select: "name", model: Group })
    .lean();

  return memberships
    .flatMap(({ group, role }) =>
      group ? [{ id: group._id.toString(), name: group.name, role }] : [],
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The user's membership of one group, or null if they aren't in it. A group
// that doesn't exist, or an id that isn't valid, also gives null.
export async function findMembership(
  userId: string,
  groupId: string,
): Promise<GroupMembership | null> {
  // The id comes from the URL, so it can be anything. Mongoose would throw
  // on one that isn't an ObjectId, so treat that as "no such group".
  if (!mongoose.isObjectIdOrHexString(groupId)) return null;

  await dbConnect();
  const membership = await Membership.findOne({ user: userId, group: groupId })
    .populate<PopulatedGroup>({ path: "group", select: "name", model: Group })
    .lean();
  if (!membership?.group) return null;

  return {
    group: { id: membership.group._id.toString(), name: membership.group.name },
    role: membership.role,
  };
}

// The first thing every page under /groups/[groupId] does. Sends signed-out
// visitors to sign in. Gives not-found both for a group that doesn't exist
// and for one the user isn't in, so nobody can find out which groups exist.
export async function requireMembership(
  groupId: string,
): Promise<GroupMembership> {
  const user = await getCurrentUser();
  const membership = await findMembership(user.id, groupId);
  if (!membership) notFound();
  return membership;
}
