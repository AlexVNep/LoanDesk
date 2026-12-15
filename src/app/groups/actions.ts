"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import dbConnect from "@/lib/mongodb";
import { getCurrentUser } from "@/lib/session";
import { Group } from "@/models/Group";
import { Membership } from "@/models/Membership";

// What the form gets back when the name is wrong: the message to show, and
// the name as it was typed so the form can keep it. On success there's
// nothing to return, because the action redirects.
export type CreateGroupState = { error: string; name: string } | null;

const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(60, "Name is too long"),
});

export async function createGroup(
  _previous: CreateGroupState,
  formData: FormData,
): Promise<CreateGroupState> {
  // 1. Who is asking, from the session. A signed-out caller is sent to sign
  // in, and nothing below runs
  const user = await getCurrentUser();

  // 2. Check the input on the server
  const typed = formData.get("name");
  const parsed = createGroupSchema.safeParse({ name: typed ?? "" });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0].message,
      name: typeof typed === "string" ? typed : "",
    };
  }

  // 3. Create the group, then make the creator its owner
  await dbConnect();
  const group = await Group.create({ name: parsed.data.name });
  try {
    await Membership.create({ user: user.id, group: group.id, role: "owner" });
  } catch (error) {
    // A group with no members can never be opened, so remove it again
    // rather than leave it behind, then let the error propagate
    await Group.findByIdAndDelete(group.id);
    throw error;
  }

  // 4. Open the new group. redirect() works by throwing, so it must stay
  // outside the try block above.
  redirect(`/groups/${group._id.toString()}`);
}
