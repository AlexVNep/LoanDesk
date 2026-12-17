"use server";

import mongoose from "mongoose";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  type ActionResult,
  groupAction,
  Refused,
  userAction,
} from "@/lib/actions";
import { clock } from "@/lib/clock";
import { emailSchema } from "@/lib/email";
import {
  hashInviteToken,
  INVITE_LIFETIME_MS,
  INVITE_PROBLEMS,
  newInviteToken,
  stateOf,
  UNKNOWN_INVITE,
} from "@/lib/invites";
import { isDuplicateKeyError } from "@/lib/mongodb";
import { Invite, INVITE_ROLES, type InviteStatus } from "@/models/Invite";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";

function unknownInvite(): Refused {
  return new Refused("rejected", UNKNOWN_INVITE.code, UNKNOWN_INVITE.message);
}

// For an invite that has expired, or been used or revoked.
function unusable(state: Exclude<InviteStatus, "pending">): Refused {
  const { code, message } = INVITE_PROBLEMS[state];
  return new Refused("rejected", code, message);
}

// Changes a pending invite to used or revoked, but only if it's still
// pending: MongoDB checks and changes it in one step. Two requests can both
// read an invite as pending, such as two accepts at the same moment, or an
// accept and a revoke. Only the first changes it. The other is refused with
// what happened to the invite.
async function changePending(
  id: mongoose.Types.ObjectId,
  status: "used" | "revoked",
) {
  const { modifiedCount } = await Invite.updateOne(
    { _id: id, status: "pending" },
    { $set: { status } },
  );
  if (modifiedCount === 1) return;

  const latest = await Invite.findById(id).select("status").lean();
  throw unusable(latest?.status === "revoked" ? "revoked" : "used");
}

// Creating an invite

const create = groupAction({
  name: "invite.create",
  roles: ["owner"],
  schema: z.object({
    email: emailSchema,
    role: z.enum(INVITE_ROLES, "Choose member or viewer."),
  }),
  run: async ({ email, role }, { user, group, setTarget }) => {
    // Someone already in the group doesn't need an invite.
    const invitee = await User.findOne({ email }).select("_id").lean();
    if (
      invitee &&
      (await Membership.exists({ user: invitee._id, group: group.id }))
    ) {
      throw new Refused(
        "rejected",
        "ALREADY_MEMBER",
        "That person is already a member of this group.",
      );
    }

    // An expired invite isn't pending any more, so mark it expired. Then the
    // unique index (see Invite.ts) lets a new one for the same email in.
    const now = clock.now();
    await Invite.updateMany(
      { group: group.id, email, status: "pending", expiresAt: { $lte: now } },
      { $set: { status: "expired" } },
    );

    const token = newInviteToken();
    const invite = await Invite.create({
      group: group.id,
      email,
      role,
      tokenHash: hashInviteToken(token),
      invitedBy: user.id,
      expiresAt: new Date(now.getTime() + INVITE_LIFETIME_MS),
    }).catch((error: unknown) => {
      // The unique index: this email already has a pending invite here.
      if (isDuplicateKeyError(error)) {
        throw new Refused(
          "rejected",
          "ALREADY_INVITED",
          "That email already has a pending invite. Revoke it to send a new one.",
        );
      }
      throw error;
    });

    setTarget("invite", invite._id.toString());
    // The owner sees the link once, now. Only its hash is stored, so nobody
    // can see it again later. NEXTAUTH_URL is the app's own address, checked
    // when the server starts (see src/instrumentation.ts).
    return {
      link: new URL(`/invites/${token}`, process.env.NEXTAUTH_URL).href,
    };
  },
});

export type CreateInviteState = ActionResult<{ link: string }> | null;

export async function createInvite(
  previous: CreateInviteState,
  formData: FormData,
): Promise<CreateInviteState> {
  const result = await create(previous, formData);
  // Show the new invite in the pending list.
  if (result.ok) refresh();
  return result;
}

// Revoking an invite

const revoke = groupAction({
  name: "invite.revoke",
  roles: ["owner"],
  schema: z.object({ inviteId: z.string() }),
  run: async ({ inviteId }, { group, setTarget }) => {
    if (!mongoose.isObjectIdOrHexString(inviteId)) throw unknownInvite();

    // Only this group's invites. Another group's invite isn't found, even by
    // an owner who knows its id.
    const invite = await Invite.findOne({ _id: inviteId, group: group.id })
      .select("status expiresAt")
      .lean();
    if (!invite) throw unknownInvite();
    setTarget("invite", inviteId);

    const state = stateOf(invite, clock.now());
    if (state !== "pending") throw unusable(state);
    await changePending(invite._id, "revoked");
    return { inviteId };
  },
});

export type RevokeInviteState = ActionResult<{ inviteId: string }> | null;

export async function revokeInvite(
  previous: RevokeInviteState,
  formData: FormData,
): Promise<RevokeInviteState> {
  const result = await revoke(previous, formData);
  // Take the invite off the pending list.
  if (result.ok) refresh();
  return result;
}

// Accepting an invite

// The invitee isn't a member yet, so this is a userAction: it needs only a
// signed-in user. The invite decides the group, and the event is filed
// under it, so the group's owners see every attempt.
const accept = userAction({
  name: "invite.accept",
  schema: z.object({ token: z.string() }),
  run: async ({ token }, { user, setGroup, setTarget }) => {
    const invite = await Invite.findOne({ tokenHash: hashInviteToken(token) })
      .select("group email role status expiresAt")
      .lean();
    if (!invite) throw unknownInvite();

    const groupId = invite.group.toString();
    setGroup(groupId);
    setTarget("invite", invite._id.toString());

    const state = stateOf(invite, clock.now());
    if (state !== "pending") throw unusable(state);

    // An invite is for one email address. Both are stored lowercased, so
    // they compare as they are.
    if (invite.email !== user.email) {
      throw new Refused(
        "denied",
        "WRONG_EMAIL",
        "This invite was sent to a different email address. Sign in with that address to accept it.",
      );
    }

    await changePending(invite._id, "used");
    try {
      await Membership.create({
        user: user.id,
        group: invite.group,
        role: invite.role,
      });
    } catch (error) {
      // Without the membership, the invite must still work, so put it back.
      await Invite.updateOne(
        { _id: invite._id },
        { $set: { status: "pending" } },
      );
      throw error;
    }

    return { groupId };
  },
});

export type AcceptInviteState = ActionResult<{ groupId: string }> | null;

// On success it opens the group's page. redirect() happens here, after the
// wrapper has written the audit event, as in createGroup.
export async function acceptInvite(
  previous: AcceptInviteState,
  formData: FormData,
): Promise<AcceptInviteState> {
  const result = await accept(previous, formData);
  if (result.ok) redirect(`/groups/${result.data.groupId}`);
  return result;
}
