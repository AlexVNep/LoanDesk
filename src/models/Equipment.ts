import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import {
  EQUIPMENT_DESCRIPTION_MAX,
  EQUIPMENT_NAME_MAX,
} from "@/lib/equipmentForm";

// An item starts active. Retiring it takes it out of use for good: there's
// no way back, and it's never deleted.
export const EQUIPMENT_STATUSES = ["active", "retired"] as const;
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

const equipmentSchema = new Schema(
  {
    group: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    // The same limits as the form (src/lib/equipmentForm.ts), as a second
    // line of defence
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: EQUIPMENT_NAME_MAX,
    },
    description: {
      type: String,
      trim: true,
      maxlength: EQUIPMENT_DESCRIPTION_MAX,
      default: "",
    },
    status: {
      type: String,
      enum: EQUIPMENT_STATUSES,
      required: true,
      default: "active",
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  {
    timestamps: true,
  },
);

export type EquipmentFields = InferSchemaType<typeof equipmentSchema>;

// Reuse the model if it already exists, as in User.ts.
export const Equipment: Model<EquipmentFields> =
  (mongoose.models.Equipment as Model<EquipmentFields> | undefined) ??
  mongoose.model<EquipmentFields>("Equipment", equipmentSchema);
