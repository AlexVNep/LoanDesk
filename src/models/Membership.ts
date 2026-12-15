import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

export const ROLES = ["owner", "member", "viewer"] as const;
export type Role = (typeof ROLES)[number];

const membershipSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    group: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    role: { type: String, enum: ROLES, required: true },
  },
  { timestamps: true },
);

// One membership per user per group. MongoDB enforces it, so a bug or two
// requests at once can't create a second. The index also makes "which groups
// is this user in?" fast, because it starts with the user.
membershipSchema.index({ user: 1, group: 1 }, { unique: true });

export type MembershipFields = InferSchemaType<typeof membershipSchema>;

export const Membership: Model<MembershipFields> =
  (mongoose.models.Membership as Model<MembershipFields> | undefined) ??
  mongoose.model<MembershipFields>("Membership", membershipSchema);
