import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { Equipment } from "@/models/Equipment";

// The Equipment model on its own. What the app does with equipment is tested
// in src/lib/equipment.test.ts and in the actions' tests.

const climbingClub = new mongoose.Types.ObjectId();
const olive = new mongoose.Types.ObjectId();

// A valid item, with whatever the test changes.
function item(fields: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    group: climbingClub,
    name: "Tent",
    description: "Sleeps four.",
    createdBy: olive,
    ...fields,
  };
}

beforeAll(async () => {
  await dbConnect();
});

beforeEach(async () => {
  await Equipment.deleteMany({});
});

describe("Equipment", () => {
  it("stores a new item as active, with every field it was given", async () => {
    const created = await Equipment.create(item());

    const stored = await Equipment.findById(created._id).lean();
    expect(stored).toMatchObject({
      group: climbingClub,
      name: "Tent",
      description: "Sleeps four.",
      status: "active",
      createdBy: olive,
    });
  });

  it("records when the item was created and last changed", async () => {
    const created = await Equipment.create(item());

    expect(created.createdAt).toBeInstanceOf(Date);
    expect(created.updatedAt).toBeInstanceOf(Date);
  });

  it("is stored in the equipment collection", () => {
    expect(Equipment.collection.collectionName).toBe("equipment");
  });

  it("trims the name and the description", async () => {
    const created = await Equipment.create(
      item({ name: "  Tent  ", description: "  Sleeps four.  " }),
    );

    expect(created.name).toBe("Tent");
    expect(created.description).toBe("Sleeps four.");
  });

  it("stores an empty description when there's none", async () => {
    const created = await Equipment.create(item({ description: undefined }));

    expect(created.description).toBe("");
  });

  it("allows several items with the same name in a group", async () => {
    await Equipment.create([item(), item()]);

    expect(await Equipment.countDocuments({ name: "Tent" })).toBe(2);
  });

  it.each(["active", "retired"])("accepts the status %s", async (status) => {
    await expect(Equipment.create(item({ status }))).resolves.toBeDefined();
  });

  it.each(["deleted", "Active", ""])(
    "refuses the status %p",
    async (status) => {
      await expect(Equipment.create(item({ status }))).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
    },
  );

  it.each(["group", "name", "createdBy"])("requires %s", async (field) => {
    await expect(
      Equipment.create(item({ [field]: undefined })),
    ).rejects.toThrow(mongoose.Error.ValidationError);
  });

  it("refuses a name that's empty after trimming", async () => {
    await expect(Equipment.create(item({ name: "   " }))).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  // The form's rules are checked before anything is saved. These are a
  // second line of defence, with the same limits.
  it("accepts a name of 80 characters and refuses one of 81", async () => {
    await expect(
      Equipment.create(item({ name: "x".repeat(80) })),
    ).resolves.toBeDefined();
    await expect(
      Equipment.create(item({ name: "x".repeat(81) })),
    ).rejects.toThrow(mongoose.Error.ValidationError);
  });

  it("accepts a description of 500 characters and refuses one of 501", async () => {
    await expect(
      Equipment.create(item({ description: "x".repeat(500) })),
    ).resolves.toBeDefined();
    await expect(
      Equipment.create(item({ description: "x".repeat(501) })),
    ).rejects.toThrow(mongoose.Error.ValidationError);
  });
});
