import { createHash, randomBytes } from "node:crypto";
import { clock } from "@/lib/clock";
import dbConnect from "@/lib/mongodb";
import { Group } from "@/models/Group";
import { Invite, type InviteRole, type InviteStatus } from "@/models/Invite";
import { User } from "@/models/User";

// How long an invite can be accepted for, from when it's created.
export const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

// A new token for an invite link: 32 bytes from the operating system's
// secure random number generator, written as URL-safe text. It has nothing
// to do with the invite's id or anything else, so nobody can guess it or
// work it out.
export function newInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

// The database stores only this hash of the token, so someone who can read
// the database still can't make a working link. A fast hash like SHA-256 is
// enough here: unlike a password, a random 32-byte token can't be found by
// trying likely values.
export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// What an invite is at the moment `now`. A pending invite whose expiresAt
// has passed has expired, whatever the database says.
export function stateOf(
  invite: { status: InviteStatus; expiresAt: Date },
  now: Date,
): InviteStatus {
  if (invite.status === "pending" && invite.expiresAt <= now) return "expired";
  return invite.status;
}

// What to tell someone about an invite that can't be accepted or revoked.
// The invite page shows the same words.
export const INVITE_PROBLEMS = {
  expired: { code: "INVITE_EXPIRED", message: "This invite has expired." },
  revoked: { code: "INVITE_REVOKED", message: "This invite has been revoked." },
  used: { code: "INVITE_USED", message: "This invite has already been used." },
} as const;

// For a token or id that matches no invite. It says nothing more, so a
// made-up link can't be used to find out anything.
export const UNKNOWN_INVITE = {
  code: "INVITE_NOT_FOUND",
  message: "This invite isn't valid.",
} as const;

export type PendingInvite = {
  id: string;
  email: string;
  role: InviteRole;
  invitedBy: string;
  expiresAt: Date;
};

// A group's pending invites, soonest to expire first, each with the name of
// the person who sent it. Only owners may see these, so check the role before
// calling it.
export async function listPendingInvites(
  groupId: string,
): Promise<PendingInvite[]> {
  await dbConnect();
  const invites = await Invite.find({
    group: groupId,
    status: "pending",
    expiresAt: { $gt: clock.now() },
  })
    .select("email role invitedBy expiresAt")
    .sort({ expiresAt: 1 })
    .populate<{ invitedBy: { name: string } | null }>({
      path: "invitedBy",
      select: "name",
      model: User,
    })
    .lean();

  return invites.map((invite) => ({
    id: invite._id.toString(),
    email: invite.email,
    role: invite.role,
    invitedBy: invite.invitedBy?.name ?? "Unknown",
    expiresAt: invite.expiresAt,
  }));
}

export type InviteForLink = {
  groupName: string;
  role: InviteRole;
  state: InviteStatus;
};

// The invite that a link's token belongs to, or null if there's none. The
// invite page shows this to whoever opens the link, so it holds only what
// the page needs: never the email the invite was sent to.
export async function findInviteByToken(
  token: string,
): Promise<InviteForLink | null> {
  await dbConnect();
  const invite = await Invite.findOne({ tokenHash: hashInviteToken(token) })
    .select("group role status expiresAt")
    .populate<{ group: { name: string } | null }>({
      path: "group",
      select: "name",
      model: Group,
    })
    .lean();
  if (!invite?.group) return null;

  return {
    groupName: invite.group.name,
    role: invite.role,
    state: stateOf(invite, clock.now()),
  };
}
