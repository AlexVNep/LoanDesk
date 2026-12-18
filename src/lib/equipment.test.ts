import mongoose from "mongoose";
import {
  canEditEquipment,
  type EquipmentSearchResult,
  findEquipment,
  groupHasEquipment,
  requireEquipment,
  searchEquipment,
} from "@/lib/equipment";
import type { EquipmentQuery } from "@/lib/equipmentQuery";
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

// The climbing club's plain list, changed only by what a test passes.
function search(query: Partial<EquipmentQuery> = {}) {
  return searchEquipment(climbingClub, {
    q: "",
    status: "active",
    page: 1,
    ...query,
  });
}

function namesOf(result: EquipmentSearchResult): string[] {
  return result.items.map((item) => item.name);
}

// "Item 01" to "Item 05", for example.
function itemNames(first: number, last: number): string[] {
  return Array.from(
    { length: last - first + 1 },
    (_, i) => `Item ${String(first + i).padStart(2, "0")}`,
  );
}

// Saves Item 01 to Item <count>, last one first, so the order they come
// back in must come from sorting.
async function saveItems(count: number): Promise<void> {
  await Equipment.insertMany(
    itemNames(1, count)
      .reverse()
      .map((name) => ({ group: climbingClub, name, createdBy: oliveId })),
  );
}

describe("searchEquipment", () => {
  it("lists the group's active items by name, ignoring case", async () => {
    const camera = await saveItem({ name: "camera" });
    const bike = await saveItem({ name: "Bike" });
    const apple = await saveItem({ name: "apple corer" });

    expect(await search()).toEqual({
      items: [
        { id: apple, name: "apple corer", status: "active" },
        { id: bike, name: "Bike", status: "active" },
        { id: camera, name: "camera", status: "active" },
      ],
      total: 3,
    });
  });

  it("gives no items and a total of 0 for a group with none", async () => {
    expect(await search()).toEqual({ items: [], total: 0 });
  });

  it("leaves out other groups' items, whatever the search and the filter", async () => {
    const tent = await saveItem({ name: "Tent" });
    await saveItem({ name: "Tent", group: bookClub });
    await saveItem({ name: "Tent", group: bookClub, status: "retired" });

    expect(await search({ q: "tent", status: "all" })).toEqual({
      items: [{ id: tent, name: "Tent", status: "active" }],
      total: 1,
    });
  });

  describe("searching", () => {
    beforeEach(async () => {
      for (const name of ["Tent", "Big tent", "Tentacle mug", "Bike"]) {
        await saveItem({ name });
      }
    });

    it("finds the search anywhere in a name, ignoring case", async () => {
      expect(namesOf(await search({ q: "TENT" }))).toEqual([
        "Big tent",
        "Tent",
        "Tentacle mug",
      ]);
      expect(namesOf(await search({ q: "ik" }))).toEqual(["Bike"]);
    });

    it("counts only the items that match", async () => {
      expect((await search({ q: "tent" })).total).toBe(3);
    });

    it("gives no items and a total of 0 when nothing matches", async () => {
      expect(await search({ q: "canoe" })).toEqual({ items: [], total: 0 });
    });
  });

  describe("matching the search exactly as typed", () => {
    beforeEach(async () => {
      for (const name of [
        "Tent (large)",
        "Regex .* guide",
        "C:\\Temp folder",
        "C++ manual",
        "[draft] poster",
        "What? sign",
        "$5 lamp",
        "Plain stool",
      ]) {
        await saveItem({ name });
      }
    });

    it.each([
      ["(", ["Tent (large)"]],
      [".*", ["Regex .* guide"]],
      ["\\", ["C:\\Temp folder"]],
      ["+", ["C++ manual"]],
      ["[", ["[draft] poster"]],
      ["?", ["What? sign"]],
      ["$", ["$5 lamp"]],
    ])("finds %p only in the names that contain it", async (q, names) => {
      expect(namesOf(await search({ q }))).toEqual(names);
    });
  });

  describe("filtering by status", () => {
    beforeEach(async () => {
      await saveItem({ name: "Axe" });
      await saveItem({ name: "Bike", status: "retired" });
      await saveItem({ name: "Canoe" });
    });

    it.each([
      ["active", ["Axe", "Canoe"]],
      ["retired", ["Bike"]],
      ["all", ["Axe", "Bike", "Canoe"]],
    ] as const)("%s shows %p", async (status, names) => {
      const result = await search({ status });
      expect(namesOf(result)).toEqual(names);
      expect(result.total).toBe(names.length);
    });

    it("gives each item's status", async () => {
      const { items } = await search({ status: "all" });
      expect(items.map((item) => item.status)).toEqual([
        "active",
        "retired",
        "active",
      ]);
    });

    it("searches within the filter", async () => {
      await saveItem({ name: "Old axe", status: "retired" });

      expect(namesOf(await search({ q: "axe" }))).toEqual(["Axe"]);
      expect(namesOf(await search({ q: "axe", status: "retired" }))).toEqual([
        "Old axe",
      ]);
    });
  });

  describe("pages", () => {
    it("puts the first 20 items on page 1, and counts them all", async () => {
      await saveItems(45);

      const result = await search({ page: 1 });
      expect(namesOf(result)).toEqual(itemNames(1, 20));
      expect(result.total).toBe(45);
    });

    it("puts the next 20 items on page 2", async () => {
      await saveItems(45);

      expect(namesOf(await search({ page: 2 }))).toEqual(itemNames(21, 40));
    });

    it("puts what's left on the last page", async () => {
      await saveItems(45);

      const result = await search({ page: 3 });
      expect(namesOf(result)).toEqual(itemNames(41, 45));
      expect(result.total).toBe(45);
    });

    it("has no items on a page past the end, but still counts them", async () => {
      await saveItems(45);

      expect(await search({ page: 4 })).toEqual({ items: [], total: 45 });
      expect(await search({ page: Number.MAX_SAFE_INTEGER })).toEqual({
        items: [],
        total: 45,
      });
    });

    it("fits exactly 20 items on one page", async () => {
      await saveItems(20);

      expect(namesOf(await search({ page: 1 }))).toEqual(itemNames(1, 20));
      expect(await search({ page: 2 })).toEqual({ items: [], total: 20 });
    });

    it("puts the 21st item on page 2", async () => {
      await saveItems(21);

      expect(namesOf(await search({ page: 2 }))).toEqual(["Item 21"]);
    });

    it("orders items with the same name by id, so none is repeated or skipped across pages", async () => {
      // 25 tents, saved last id first, so the order they're stored in isn't
      // the order of their ids.
      const ids = Array.from(
        { length: 25 },
        () => new mongoose.Types.ObjectId(),
      );
      await Equipment.insertMany(
        [...ids].reverse().map((_id) => ({
          _id,
          group: climbingClub,
          name: "Tent",
          createdBy: oliveId,
        })),
      );

      const page1 = await search({ page: 1 });
      const page2 = await search({ page: 2 });
      expect(page1.items).toHaveLength(20);
      expect([...page1.items, ...page2.items].map((item) => item.id)).toEqual(
        ids.map((id) => id.toString()),
      );
    });
  });
});

describe("groupHasEquipment", () => {
  it("is false for a group with no items", async () => {
    expect(await groupHasEquipment(climbingClub)).toBe(false);
  });

  it("is true for a group with only retired items", async () => {
    await saveItem({ status: "retired" });

    expect(await groupHasEquipment(climbingClub)).toBe(true);
  });

  it("doesn't count other groups' items", async () => {
    await saveItem({ group: bookClub });

    expect(await groupHasEquipment(climbingClub)).toBe(false);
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
