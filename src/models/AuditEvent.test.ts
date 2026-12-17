import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { AuditEvent } from "@/models/AuditEvent";

const actor = new mongoose.Types.ObjectId();
const group = new mongoose.Types.ObjectId();

// A valid event. Each test changes only what it's about. It's typed loosely
// so tests can also pass values the model must refuse.
function event(fields: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    actor,
    group,
    action: "equipment.retire",
    outcome: "success",
    ...fields,
  };
}

beforeAll(async () => {
  await dbConnect();
});

describe("AuditEvent model", () => {
  it("stores who did what to which thing in which group, how it went and why", async () => {
    const equipmentId = new mongoose.Types.ObjectId();

    const saved = await AuditEvent.create(
      event({
        target: { type: "equipment", id: equipmentId },
        outcome: "denied",
        reason: "ROLE_NOT_ALLOWED",
      }),
    );

    const found = await AuditEvent.findById(saved._id).lean();
    expect(found?.actor?.toString()).toBe(actor.toString());
    expect(found?.group?.toString()).toBe(group.toString());
    expect(found?.action).toBe("equipment.retire");
    expect(found?.target?.type).toBe("equipment");
    expect(found?.target?.id.toString()).toBe(equipmentId.toString());
    expect(found?.outcome).toBe("denied");
    expect(found?.reason).toBe("ROLE_NOT_ALLOWED");
  });

  it("records when it happened", async () => {
    const before = Date.now();

    const saved = await AuditEvent.create(event());

    expect(saved.at).toBeInstanceOf(Date);
    expect(saved.at.getTime()).toBeGreaterThanOrEqual(before);
    expect(saved.at.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("leaves the actor, group, target and reason empty when there are none", async () => {
    // For example, a signed-out request that didn't name a group.
    const saved = await AuditEvent.create({
      action: "group.create",
      outcome: "denied",
      reason: "NOT_SIGNED_IN",
    });

    const found = await AuditEvent.findById(saved._id).lean();
    expect(found?.actor).toBeNull();
    expect(found?.group).toBeNull();
    expect(found?.target).toBeNull();
    expect(found?.reason).toBe("NOT_SIGNED_IN");

    const success = await AuditEvent.create(event());
    expect(success.reason).toBeNull();
  });

  it.each(["success", "denied", "rejected", "error"])(
    "accepts the outcome %s",
    async (outcome) => {
      await expect(AuditEvent.create(event({ outcome }))).resolves.toBeDefined();
    },
  );

  it("rejects any other outcome", async () => {
    await expect(AuditEvent.create(event({ outcome: "maybe" }))).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it.each(["action", "outcome"])("requires %s", async (field) => {
    await expect(
      AuditEvent.create(event({ [field]: undefined })),
    ).rejects.toThrow(mongoose.Error.ValidationError);
  });

  it("can't be changed once it's written", async () => {
    const saved = await AuditEvent.create(event());
    const byId = { _id: saved._id };

    await expect(AuditEvent.updateOne(byId, { outcome: "error" })).rejects.toThrow();
    await expect(AuditEvent.updateMany({}, { outcome: "error" })).rejects.toThrow();
    await expect(
      AuditEvent.findOneAndUpdate(byId, { outcome: "error" }),
    ).rejects.toThrow();
    await expect(
      AuditEvent.findByIdAndUpdate(saved._id, { outcome: "error" }),
    ).rejects.toThrow();
    await expect(
      AuditEvent.replaceOne(byId, event({ outcome: "error" })),
    ).rejects.toThrow();

    saved.outcome = "error";
    await expect(saved.save()).rejects.toThrow();

    const stored = await AuditEvent.findById(saved._id).lean();
    expect(stored?.outcome).toBe("success");
  });

  it("can't be deleted", async () => {
    const saved = await AuditEvent.create(event());
    const before = await AuditEvent.countDocuments();

    await expect(AuditEvent.deleteOne({ _id: saved._id })).rejects.toThrow();
    await expect(AuditEvent.deleteMany({})).rejects.toThrow();
    await expect(AuditEvent.findOneAndDelete({ _id: saved._id })).rejects.toThrow();
    await expect(AuditEvent.findByIdAndDelete(saved._id)).rejects.toThrow();
    await expect(saved.deleteOne()).rejects.toThrow();

    expect(await AuditEvent.countDocuments()).toBe(before);
  });
});
