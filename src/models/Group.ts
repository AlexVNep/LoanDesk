import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const groupSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
  },
  { timestamps: true },
);

export type GroupFields = InferSchemaType<typeof groupSchema>;

// Reuse the model if it already exists, as in User.ts.
export const Group: Model<GroupFields> =
  (mongoose.models.Group as Model<GroupFields> | undefined) ??
  mongoose.model<GroupFields>("Group", groupSchema);
