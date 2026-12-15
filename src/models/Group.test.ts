import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { Group } from "@/models/Group";

// A group is just a name for now. Who belongs to it, and as what, lives in
// Membership.

beforeAll(async () => {
  await dbConnect();
});

describe("Group model", () => {
  it("stores the name trimmed", async () => {
    const group = await Group.create({ name: "  Climbing club  " });

    expect(group.name).toBe("Climbing club");
  });

  it("requires a name", async () => {
    await expect(Group.create({ name: "" })).rejects.toBeInstanceOf(
      mongoose.Error.ValidationError,
    );
  });

  it("rejects a name longer than 60 characters", async () => {
    await expect(Group.create({ name: "a".repeat(61) })).rejects.toBeInstanceOf(
      mongoose.Error.ValidationError,
    );
  });

  it("records when the group was created and last updated", async () => {
    const group = await Group.create({ name: "Book club" });

    expect(group.createdAt).toBeInstanceOf(Date);
    expect(group.updatedAt).toBeInstanceOf(Date);
  });
});
