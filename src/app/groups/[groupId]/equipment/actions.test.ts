import mongoose from "mongoose";
import { refresh } from "next/cache";
import {
  createEquipment,
  editEquipment,
  retireEquipment,
} from "@/app/groups/[groupId]/equipment/actions";
import type { SessionUser } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import { AuditEvent } from "@/models/AuditEvent";
import { Equipment } from "@/models/Equipment";
import { Group } from "@/models/Group";
import { Membership, type Role } from "@/models/Membership";
import { User } from "@/models/User";
import { outcomeOf } from "../../../../../test/navigation";
import { signInAs, signOut } from "../../../../../test/session";

// The session is a mock that each test sets with signInAs() or signOut().
jest.mock("next-auth", () => ({
  __esModule: true,
  ...jest.requireActual("next-auth"),
  getServerSession: jest.fn(),
}));

// refresh() only works inside a real Next.js request, so it's replaced with a
// mock, and the tests check that it was called. Everything else, the
// database included, is real.
jest.mock("next/cache", () => ({ refresh: jest.fn() }));

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value);
  }
  return data;
}

// The one audit event the call under test wrote, with ids as strings. Fails
// the test if there are none or more than one.
async function theAuditEvent() {
  const events = await AuditEvent.find().lean();
  expect(events).toHaveLength(1);
  const [event] = events;
  return {
    actor: event.actor?.toString() ?? null,
    group: event.group?.toString() ?? null,
    action: event.action,
    target: event.target
      ? { type: event.target.type, id: event.target.id.toString() }
      : null,
    outcome: event.outcome,
    reason: event.reason,
  };
}

async function createUser(name: string): Promise<SessionUser> {
  const user = await User.create({
    name,
    email: `${name.toLowerCase()}@example.com`,
    passwordHash: "not-a-real-hash",
  });
  return { id: user._id.toString(), name: user.name, email: user.email };
}

let olive: SessionUser; // owner of the climbing club
let max: SessionUser; // member of the climbing club
let vic: SessionUser; // viewer in the climbing club
let bea: SessionUser; // owner of the book club, not in the climbing club
let mia: SessionUser; // member of both clubs
let clubId: string;
let bookClubId: string;

beforeAll(async () => {
  await dbConnect();

  [olive, max, vic, bea, mia] = await Promise.all(
    ["Olive", "Max", "Vic", "Bea", "Mia"].map(createUser),
  );
  const [club, bookClub] = await Group.create([
    { name: "Climbing club" },
    { name: "Book club" },
  ]);
  clubId = club._id.toString();
  bookClubId = bookClub._id.toString();

  const members: [SessionUser, string, Role][] = [
    [olive, clubId, "owner"],
    [max, clubId, "member"],
    [vic, clubId, "viewer"],
    [mia, clubId, "member"],
    [bea, bookClubId, "owner"],
    [mia, bookClubId, "member"],
  ];
  await Membership.create(
    members.map(([user, group, role]) => ({ user: user.id, group, role })),
  );
});

beforeEach(async () => {
  await Equipment.deleteMany({});
  // The AuditEvent model refuses deletes, so empty it through the driver.
  await AuditEvent.collection.deleteMany({});
  jest.mocked(refresh).mockClear();
  signInAs(max);
});

afterEach(() => {
  jest.restoreAllMocks();
});

// Saves an item straight to the database, with no action and no audit
// event, and returns its id.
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
    group: fields.group ?? clubId,
    name: fields.name ?? "Tent",
    description: fields.description ?? "Sleeps four.",
    status: fields.status ?? "active",
    createdBy: fields.createdBy ?? olive.id,
  });
  return item._id.toString();
}

// An item as it is in the database now, with ids as strings.
async function stored(itemId: string) {
  const item = await Equipment.findById(itemId).lean();
  if (!item) return null;
  return {
    group: item.group.toString(),
    name: item.name,
    description: item.description,
    status: item.status,
    createdBy: item.createdBy.toString(),
  };
}

function itemPage(groupId: string, itemId: string): string {
  return `/groups/${groupId}/equipment/${itemId}`;
}

// Each rule in the schema, broken once. The schema's own tests check the
// rules in detail. These check that the actions use it, and that the error
// comes back against the right field.
const INVALID: [string, Record<string, string>, string, string][] = [
  ["an empty name", { name: "" }, "name", "Name is required."],
  ["a name of only spaces", { name: "   " }, "name", "Name is required."],
  [
    "a name of 81 characters",
    { name: "x".repeat(81) },
    "name",
    "Name can be at most 80 characters.",
  ],
  [
    "a description of 501 characters",
    { description: "x".repeat(501) },
    "description",
    "Description can be at most 500 characters.",
  ],
];

describe("createEquipment", () => {
  // Max, a member, adds a tent to the climbing club, unless a test says
  // otherwise.
  function create(fields: Record<string, string> = {}) {
    return createEquipment(
      null,
      form({
        groupId: clubId,
        name: "Tent",
        description: "Sleeps four.",
        ...fields,
      }),
    );
  }

  it.each([
    ["an owner", () => olive],
    ["a member", () => max],
  ])("lets %s add an item, and opens its page", async (_role, user) => {
    signInAs(user());

    const outcome = await outcomeOf(create());

    const [item] = await Equipment.find().lean();
    const itemId = item._id.toString();
    expect(outcome).toEqual({ redirect: itemPage(clubId, itemId) });
    expect(await stored(itemId)).toEqual({
      group: clubId,
      name: "Tent",
      description: "Sleeps four.",
      status: "active",
      createdBy: user().id,
    });
  });

  it("writes an equipment.create success event for the group, with the item as its target", async () => {
    await outcomeOf(create());

    const [item] = await Equipment.find().lean();
    expect(await theAuditEvent()).toEqual({
      actor: max.id,
      group: clubId,
      action: "equipment.create",
      target: { type: "equipment", id: item._id.toString() },
      outcome: "success",
      reason: null,
    });
  });

  it("trims the name and the description", async () => {
    await outcomeOf(create({ name: "  Tent  ", description: "  Sleeps four. " }));

    const [item] = await Equipment.find().lean();
    expect(item).toMatchObject({ name: "Tent", description: "Sleeps four." });
  });

  it("adds an item with no description", async () => {
    await outcomeOf(create({ description: "" }));

    const [item] = await Equipment.find().lean();
    expect(item).toMatchObject({ name: "Tent", description: "" });
  });

  it("adds an item with an 80-character name and a 500-character description", async () => {
    await outcomeOf(
      create({ name: "x".repeat(80), description: "y".repeat(500) }),
    );

    const [item] = await Equipment.find().lean();
    expect(item).toMatchObject({
      name: "x".repeat(80),
      description: "y".repeat(500),
    });
  });

  it.each(INVALID)(
    "rejects %s, with the error against its field",
    async (_description, fields, field, message) => {
      const result = await create(fields);

      expect(result).toEqual({
        ok: false,
        code: "INVALID_INPUT",
        message: "Check the fields marked below.",
        fieldErrors: { [field]: [message] },
        values: {
          groupId: clubId,
          name: "Tent",
          description: "Sleeps four.",
          ...fields,
        },
      });
      expect(await Equipment.countDocuments()).toBe(0);
      expect(await theAuditEvent()).toMatchObject({
        group: clubId,
        action: "equipment.create",
        target: null,
        outcome: "rejected",
        reason: "INVALID_INPUT",
      });
    },
  );

  it("rejects a form with no name", async () => {
    const result = await createEquipment(
      null,
      form({ groupId: clubId, description: "" }),
    );

    expect(result).toMatchObject({ ok: false, code: "INVALID_INPUT" });
    expect(result?.ok === false && result.fieldErrors).toHaveProperty("name");
    expect(await Equipment.countDocuments()).toBe(0);
  });

  it("doesn't let a viewer add items", async () => {
    signInAs(vic);

    const result = await create();

    expect(result).toMatchObject({ ok: false, code: "ROLE_NOT_ALLOWED" });
    expect(await Equipment.countDocuments()).toBe(0);
    expect(await theAuditEvent()).toMatchObject({
      actor: vic.id,
      group: clubId,
      action: "equipment.create",
      outcome: "denied",
      reason: "ROLE_NOT_ALLOWED",
    });
  });

  it("treats someone outside the group as if it doesn't exist", async () => {
    signInAs(bea);

    const result = await create();

    expect(result).toMatchObject({ ok: false, code: "NOT_MEMBER" });
    expect(await Equipment.countDocuments()).toBe(0);
    expect(await theAuditEvent()).toMatchObject({
      actor: bea.id,
      outcome: "denied",
      reason: "NOT_MEMBER",
    });
  });

  it("doesn't let a signed-out visitor add items", async () => {
    signOut();

    const result = await create();

    expect(result).toMatchObject({ ok: false, code: "NOT_SIGNED_IN" });
    expect(await Equipment.countDocuments()).toBe(0);
    expect(await theAuditEvent()).toMatchObject({
      actor: null,
      outcome: "denied",
      reason: "NOT_SIGNED_IN",
    });
  });

  it("ignores a group, a status or a creator sent with the form", async () => {
    await outcomeOf(
      create({ group: bookClubId, status: "retired", createdBy: bea.id }),
    );

    const [item] = await Equipment.find().lean();
    expect(await stored(item._id.toString())).toMatchObject({
      group: clubId,
      status: "active",
      createdBy: max.id,
    });
  });
});

describe("editEquipment", () => {
  let tentId: string;

  beforeEach(async () => {
    // Olive added the tent.
    tentId = await saveItem({ name: "Tent", description: "Sleeps four." });
  });

  // Max, a member, renames the tent, unless a test says otherwise.
  function edit(fields: Record<string, string> = {}) {
    return editEquipment(
      null,
      form({
        groupId: clubId,
        itemId: tentId,
        name: "Big tent",
        description: "Sleeps six.",
        ...fields,
      }),
    );
  }

  it.each([
    ["an owner", () => olive],
    ["a member", () => max],
  ])("lets %s edit an item, and opens its page", async (_role, user) => {
    signInAs(user());

    const outcome = await outcomeOf(edit());

    expect(outcome).toEqual({ redirect: itemPage(clubId, tentId) });
    expect(await stored(tentId)).toMatchObject({
      name: "Big tent",
      description: "Sleeps six.",
    });
  });

  it("writes an equipment.edit success event for the group, with the item as its target", async () => {
    await outcomeOf(edit());

    expect(await theAuditEvent()).toEqual({
      actor: max.id,
      group: clubId,
      action: "equipment.edit",
      target: { type: "equipment", id: tentId },
      outcome: "success",
      reason: null,
    });
  });

  it("trims the name and the description", async () => {
    await outcomeOf(edit({ name: "  Big tent ", description: " Sleeps six.  " }));

    expect(await stored(tentId)).toMatchObject({
      name: "Big tent",
      description: "Sleeps six.",
    });
  });

  it("can remove the description", async () => {
    await outcomeOf(edit({ description: "" }));

    expect(await stored(tentId)).toMatchObject({ description: "" });
  });

  it("succeeds when nothing has changed", async () => {
    const outcome = await outcomeOf(
      edit({ name: "Tent", description: "Sleeps four." }),
    );

    expect(outcome).toEqual({ redirect: itemPage(clubId, tentId) });
    expect(await theAuditEvent()).toMatchObject({ outcome: "success" });
  });

  it("changes only the name and the description, whatever else the form sends", async () => {
    await outcomeOf(
      edit({ group: bookClubId, status: "retired", createdBy: bea.id }),
    );

    expect(await stored(tentId)).toEqual({
      group: clubId,
      name: "Big tent",
      description: "Sleeps six.",
      status: "active",
      createdBy: olive.id,
    });
  });

  it("can't move an item to another group the user is in", async () => {
    // Mia is a member of both clubs. She sends the book club's id with the
    // climbing club's tent.
    signInAs(mia);

    const result = await edit({ groupId: bookClubId });

    expect(result).toMatchObject({
      ok: false,
      code: "ITEM_NOT_FOUND",
      message: "This item doesn't exist.",
    });
    expect(await stored(tentId)).toMatchObject({
      group: clubId,
      name: "Tent",
    });
  });

  it.each(INVALID)(
    "rejects %s, with the error against its field",
    async (_description, fields, field, message) => {
      const result = await edit(fields);

      expect(result).toMatchObject({
        ok: false,
        code: "INVALID_INPUT",
        fieldErrors: { [field]: [message] },
      });
      expect(await stored(tentId)).toMatchObject({
        name: "Tent",
        description: "Sleeps four.",
      });
      expect(await theAuditEvent()).toMatchObject({
        action: "equipment.edit",
        outcome: "rejected",
        reason: "INVALID_INPUT",
      });
    },
  );

  it("doesn't let a viewer edit items", async () => {
    signInAs(vic);

    const result = await edit();

    expect(result).toMatchObject({ ok: false, code: "ROLE_NOT_ALLOWED" });
    expect(await stored(tentId)).toMatchObject({ name: "Tent" });
    expect(await theAuditEvent()).toMatchObject({
      actor: vic.id,
      action: "equipment.edit",
      outcome: "denied",
      reason: "ROLE_NOT_ALLOWED",
    });
  });

  it("treats someone outside the group as if it doesn't exist", async () => {
    signInAs(bea);

    const result = await edit();

    expect(result).toMatchObject({ ok: false, code: "NOT_MEMBER" });
    expect(await stored(tentId)).toMatchObject({ name: "Tent" });
  });

  it("can't edit another group's item, even with its id", async () => {
    const atlasId = await saveItem({ group: bookClubId, name: "Atlas" });

    const result = await edit({ itemId: atlasId });

    expect(result).toMatchObject({ ok: false, code: "ITEM_NOT_FOUND" });
    expect(await stored(atlasId)).toMatchObject({ name: "Atlas" });
    expect(await theAuditEvent()).toMatchObject({
      actor: max.id,
      group: clubId,
      action: "equipment.edit",
      target: null,
      outcome: "rejected",
      reason: "ITEM_NOT_FOUND",
    });
  });

  it.each([
    ["an id that matches no item", new mongoose.Types.ObjectId().toString()],
    ["an id that isn't valid", "not-an-id"],
  ])("rejects %s", async (_description, itemId) => {
    const result = await edit({ itemId });

    expect(result).toMatchObject({ ok: false, code: "ITEM_NOT_FOUND" });
  });

  it("rejects editing a retired item", async () => {
    await Equipment.updateOne({ _id: tentId }, { status: "retired" });

    const result = await edit();

    expect(result).toMatchObject({
      ok: false,
      code: "ITEM_RETIRED",
      message: "Retired items can't be edited.",
    });
    expect(await stored(tentId)).toMatchObject({
      name: "Tent",
      status: "retired",
    });
    expect(await theAuditEvent()).toMatchObject({
      action: "equipment.edit",
      target: { type: "equipment", id: tentId },
      outcome: "rejected",
      reason: "ITEM_RETIRED",
    });
  });

  it("doesn't change an item that's retired after the edit has read it", async () => {
    // Another request retires the tent just after the edit has found it
    // active, and just before the edit saves its changes.
    const save = Equipment.updateOne.bind(Equipment);
    jest.spyOn(Equipment, "updateOne").mockImplementationOnce(((
      ...args: Parameters<typeof save>
    ) =>
      Equipment.collection
        .updateOne(
          { _id: new mongoose.Types.ObjectId(tentId) },
          { $set: { status: "retired" } },
        )
        .then(() => save(...args))) as unknown as typeof save);

    const result = await edit();

    expect(result).toMatchObject({ ok: false, code: "ITEM_RETIRED" });
    expect(await stored(tentId)).toMatchObject({
      name: "Tent",
      description: "Sleeps four.",
      status: "retired",
    });
  });

  it("doesn't let a signed-out visitor edit items", async () => {
    signOut();

    const result = await edit();

    expect(result).toMatchObject({ ok: false, code: "NOT_SIGNED_IN" });
    expect(await stored(tentId)).toMatchObject({ name: "Tent" });
  });
});

describe("retireEquipment", () => {
  let tentId: string;

  beforeEach(async () => {
    tentId = await saveItem({ name: "Tent", description: "Sleeps four." });
  });

  // Max, a member, retires the tent, unless a test says otherwise.
  function retire(fields: Record<string, string> = {}) {
    return retireEquipment(
      null,
      form({ groupId: clubId, itemId: tentId, ...fields }),
    );
  }

  it.each([
    ["an owner", () => olive],
    ["a member", () => max],
  ])("lets %s retire an item", async (_role, user) => {
    signInAs(user());

    const result = await retire();

    expect(result).toEqual({ ok: true, data: { itemId: tentId } });
    expect(await stored(tentId)).toMatchObject({ status: "retired" });
  });

  it("keeps the item's name, description, group and creator", async () => {
    await retire();

    expect(await stored(tentId)).toEqual({
      group: clubId,
      name: "Tent",
      description: "Sleeps four.",
      status: "retired",
      createdBy: olive.id,
    });
  });

  it("refreshes the page, so it shows the item as retired", async () => {
    await retire();

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("writes an equipment.retire success event for the group, with the item as its target", async () => {
    await retire();

    expect(await theAuditEvent()).toEqual({
      actor: max.id,
      group: clubId,
      action: "equipment.retire",
      target: { type: "equipment", id: tentId },
      outcome: "success",
      reason: null,
    });
  });

  it("rejects retiring an item that's already retired", async () => {
    await Equipment.updateOne({ _id: tentId }, { status: "retired" });

    const result = await retire();

    expect(result).toMatchObject({
      ok: false,
      code: "ALREADY_RETIRED",
      message: "This item is already retired.",
    });
    expect(refresh).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toMatchObject({
      action: "equipment.retire",
      target: { type: "equipment", id: tentId },
      outcome: "rejected",
      reason: "ALREADY_RETIRED",
    });
  });

  it("retires an item once when it's retired five times at the same moment", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => retire()),
    );

    const succeeded = results.filter((result) => result?.ok);
    const codes = results.flatMap((result) =>
      result?.ok === false ? [result.code] : [],
    );
    expect(succeeded).toHaveLength(1);
    expect(codes).toEqual(Array(4).fill("ALREADY_RETIRED"));
    expect(
      await AuditEvent.countDocuments({
        action: "equipment.retire",
        outcome: "success",
      }),
    ).toBe(1);
  });

  it("doesn't let a viewer retire items", async () => {
    signInAs(vic);

    const result = await retire();

    expect(result).toMatchObject({ ok: false, code: "ROLE_NOT_ALLOWED" });
    expect(await stored(tentId)).toMatchObject({ status: "active" });
    expect(refresh).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toMatchObject({
      actor: vic.id,
      action: "equipment.retire",
      outcome: "denied",
      reason: "ROLE_NOT_ALLOWED",
    });
  });

  it("treats someone outside the group as if it doesn't exist", async () => {
    signInAs(bea);

    const result = await retire();

    expect(result).toMatchObject({ ok: false, code: "NOT_MEMBER" });
    expect(await stored(tentId)).toMatchObject({ status: "active" });
  });

  it("can't retire another group's item, even with its id", async () => {
    const atlasId = await saveItem({ group: bookClubId, name: "Atlas" });

    const result = await retire({ itemId: atlasId });

    expect(result).toMatchObject({ ok: false, code: "ITEM_NOT_FOUND" });
    expect(await stored(atlasId)).toMatchObject({ status: "active" });
    expect(await theAuditEvent()).toMatchObject({
      group: clubId,
      action: "equipment.retire",
      target: null,
      outcome: "rejected",
      reason: "ITEM_NOT_FOUND",
    });
  });

  it.each([
    ["an id that matches no item", new mongoose.Types.ObjectId().toString()],
    ["an id that isn't valid", "not-an-id"],
  ])("rejects %s", async (_description, itemId) => {
    const result = await retire({ itemId });

    expect(result).toMatchObject({ ok: false, code: "ITEM_NOT_FOUND" });
  });

  it("doesn't let a signed-out visitor retire items", async () => {
    signOut();

    const result = await retire();

    expect(result).toMatchObject({ ok: false, code: "NOT_SIGNED_IN" });
    expect(await stored(tentId)).toMatchObject({ status: "active" });
  });
});
