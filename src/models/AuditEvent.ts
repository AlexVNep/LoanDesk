import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

export const OUTCOMES = ["success", "denied", "rejected", "error"] as const;
export type Outcome = (typeof OUTCOMES)[number];

// The thing an action worked on, such as {type: "group", id: <its id> }
const targetSchema = new Schema(
  {
    type: { type: String, required: true },
    id: { type: Schema.Types.ObjectId, required: true },
  },
  { _id: false },
);

const auditEventSchema = new Schema({
  at: { type: Date, required: true, default: Date.now },
  // Empty when nobody was signed in
  actor: { type: Schema.Types.ObjectId, ref: "User", default: null },
  // Empty when the request didn't name a valid group
  group: { type: Schema.Types.ObjectId, ref: "Group", default: null },
  action: { type: String, required: true },
  target: { type: targetSchema, default: null },
  outcome: { type: String, enum: OUTCOMES, required: true },
  reason: { type: String, default: null },
});

// Audit events are append-only. These hooks make every Mongoose call that
// would change or delete one fail, so a mistake in our own code can't rewrite
// history. (Anyone with direct access to the database still could.)
auditEventSchema.pre(
  [
    "updateOne",
    "updateMany",
    "replaceOne",
    "findOneAndReplace",
    "findOneAndUpdate",
    "findOneAndDelete",
    "deleteOne",
    "deleteMany",
  ],
  () => {
    throw new Error("Audit events can't be changed or deleted");
  },
);

auditEventSchema.pre("save", function () {
  if (!this.isNew) {
    throw new Error("Audit events can't be changed or deleted.");
  }
});

export type AuditEventFields = InferSchemaType<typeof auditEventSchema>;

export const AuditEvent: Model<AuditEventFields> =
  (mongoose.models.AuditEvent as Model<AuditEventFields> | undefined) ??
  mongoose.model<AuditEventFields>("AuditEvent", auditEventSchema);
