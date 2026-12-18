import mongoose from "mongoose";
import {
  canEditEquipment,
  findEquipment,
  listActiveEquipment,
  requireEquipment,
} from "@/lib/equipment";
import dbConnect from "@/lib/mongodb";
import { Equipment } from "@/models/Equipment";
import { User } from "@/models/User";
import { outcomeOf } from "../../test/navigation";

// The helpers the equipment pages read with. Every one of them takes the
// group's id, and an item in another group behaves as if it didn't exist.

const climbingClub = new mongoose.Types.ObjectId().toString();
const bookClub = new mongoose.Types.ObjectId().toString();
let oliveId: string;

async function saveItem(
  fields: {
    group?: string;
    name?: string;
    description?: string;
    status?: "active" | "retired";
    createdBy?: string;
  } = {},
): Promise<string> {
  const item = await Equipment.create({
    group: fields.group ?? climbingClub,
    name: fields.name ?? "Tent",
    description: fields.description ?? "",
    status: fields.status ?? "active",
    createdBy: fields.createdBy ?? oliveId,
  });
  return item._id.toString();
}

beforeAll(async () => {
  await dbConnect();
  const olive = await User.create({
    name: "Olive",
    email: "olive@example.com",
    passwordHash: "not-a-real-hash",
  });
  oliveId = olive._id.toString();
});

beforeEach(async () => {
  await Equipment.deleteMany({});
});

describe("canEditEquipment", () => {
  it.each([
    ["owner", true],
    ["member", true],
    ["viewer", false],
  ] as const)("%s: %p", (role, expected) => {
    expect(canEditEquipment(role)).toBe(expected);
  });
});

describe("listActiveEquipment", () => {
  it("lists the group's active items by name, ignoring case", async () => {
    const camera = await saveItem({ name: "camera" });
    const bike = await saveItem({ name: "Bike" });
    const apple = await saveItem({ name: "apple corer" });

    expect(await listActiveEquipment(climbingClub)).toEqual([
      { id: apple, name: "apple corer" },
      { id: bike, name: "Bike" },
      { id: camera, name: "camera" },
    ]);
  });

  it("leaves out retired items", async () => {
    const tent = await saveItem({ name: "Tent" });
    await saveItem({ name: "Old tent", status: "retired" });

    expect(await listActiveEquipment(climbingClub)).toEqual([
      { id: tent, name: "Tent" },
    ]);
  });

  it("leaves out other groups' items", async () => {
    const tent = await saveItem({ name: "Tent" });
    await saveItem({ name: "Atlas", group: bookClub });

    expect(await listActiveEquipment(climbingClub)).toEqual([
      { id: tent, name: "Tent" },
    ]);
  });

  it("gives an empty list for a group with no active items", async () => {
    await saveItem({ status: "retired" });

    expect(await listActiveEquipment(climbingClub)).toEqual([]);
  });
});

describe("findEquipment", () => {
  it("gives the item, with the name of the person who added it", async () => {
    const id = await saveItem({ name: "Tent", description: "Sleeps four." });

    const found = await findEquipment(climbingClub, id);

    expect(found).toEqual({
      id,
      name: "Tent",
      description: "Sleeps four.",
      status: "active",
      createdBy: "Olive",
      createdAt: expect.any(Date),
    });
  });

  it("finds a retired item too", async () => {
    const id = await saveItem({ status: "retired" });

    expect(await findEquipment(climbingClub, id)).toMatchObject({
      status: "retired",
    });
  });

  it("says Unknown when the person who added it no longer exists", async () => {
    const id = await saveItem({
      createdBy: new mongoose.Types.ObjectId().toString(),
    });

    expect(await findEquipment(climbingClub, id)).toMatchObject({
      createdBy: "Unknown",
    });
  });

  it("doesn't find another group's item, even with its id", async () => {
    const atlas = await saveItem({ name: "Atlas", group: bookClub });

    expect(await findEquipment(climbingClub, atlas)).toBeNull();
  });

  it.each([
    ["an id that matches no item", new mongoose.Types.ObjectId().toString()],
    ["an id that isn't valid", "not-an-id"],
    ["an empty id", ""],
  ])("gives null for %s", async (_description, id) => {
    await saveItem();

    expect(await findEquipment(climbingClub, id)).toBeNull();
  });
});

describe("requireEquipment", () => {
  it("gives the item when it's in the group", async () => {
    const id = await saveItem({ name: "Tent" });

    expect(await requireEquipment(climbingClub, id)).toMatchObject({
      id,
      name: "Tent",
    });
  });

  it("gives not-found for another group's item", async () => {
    const atlas = await saveItem({ group: bookClub });

    expect(await outcomeOf(requireEquipment(climbingClub, atlas))).toEqual({
      notFound: true,
    });
  });

  it.each([
    ["an id that matches no item", new mongoose.Types.ObjectId().toString()],
    ["an id that isn't valid", "not-an-id"],
  ])("gives not-found for %s", async (_description, id) => {
    expect(await outcomeOf(requireEquipment(climbingClub, id))).toEqual({
      notFound: true,
    });
  });
});
