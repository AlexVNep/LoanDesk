"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { type ActionResult, userAction } from "@/lib/actions";
import { Group } from "@/models/Group";
import { Membership } from "@/models/Membership";

const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(60, "Name is too long"),
});

// Any signed-in user may create a group, and there's no group to be a member
// of until it exists, so this is a userAction rather than a groupAction.
const create = userAction({
  name: "group.create",
  schema: createGroupSchema,
  run: async ({ name }, { user, setGroup, setTarget }) => {
    const group = await Group.create({ name });
    try {
      await Membership.create({
        user: user.id,
        group: group._id,
        role: "owner",
      });
    } catch (error) {
      // A group with no members can never be opened, so remove it again
      // rather than leave it behind, then let the error through.
      await Group.findByIdAndDelete(group._id);
      throw error;
    }

    // File the audit event under the new group, so it's the first entry in
    // the group's own log.
    const groupId = group._id.toString();
    setGroup(groupId);
    setTarget("group", groupId);
    return { groupId };
  },
});

export type CreateGroupState = ActionResult<{ groupId: string }> | null;

// The create-group form's action. On success it opens the new group's page.
// redirect() works by throwing, so it happens here, after the wrapper has
// written the audit event, and never inside run().
export async function createGroup(
  previous: CreateGroupState,
  formData: FormData,
): Promise<CreateGroupState> {
  const result = await create(previous, formData);
  if (result.ok) redirect(`/groups/${result.data.groupId}`);
  return result;
}
