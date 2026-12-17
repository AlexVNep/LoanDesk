import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

// Owners invite people as members or viewers, never as owners.
export const INVITE_ROLES = ["member", "viewer"] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];

// An invite starts pending. Accepting it makes it used, and revoking it makes
// it revoked. Once its expiresAt has passed it has expired, but it stays
// pending in the database until a new invite for the same email replaces it
// (see createInvite). So "pending" in the database isn't enough: always check
// expiresAt too.
export const INVITE_STATUSES = [
  "pending",
  "used",
  "revoked",
  "expired",
] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

const inviteSchema = new Schema(
  {
    group: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    // Stored the way User stores emails, so the two compare equal.
    email: { type: String, required: true, trim: true, lowercase: true },
    role: { type: String, enum: INVITE_ROLES, required: true },
    // A hash of the token in the invite link, never the token itself.
    tokenHash: { type: String, required: true, unique: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    expiresAt: { type: Date, required: true },
    status: {
      type: String,
      enum: INVITE_STATUSES,
      required: true,
      default: "pending",
    },
  },
  { timestamps: true },
);

// At most one pending invite per email per group. MongoDB enforces it, so two
// requests at the same moment can't both create one. Used, revoked and
// expired invites aren't in the index, so they never block a new invite.
inviteSchema.index(
  { group: 1, email: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } },
);

export type InviteFields = InferSchemaType<typeof inviteSchema>;

// Reuse the model if it already exists, as in User.ts.
export const Invite: Model<InviteFields> =
  (mongoose.models.Invite as Model<InviteFields> | undefined) ??
  mongoose.model<InviteFields>("Invite", inviteSchema);
