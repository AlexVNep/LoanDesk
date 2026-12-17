import type { SessionUser } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
import { AuditEvent } from "@/models/AuditEvent";
import { Group } from "@/models/Group";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";
import { createGroup } from "@/app/groups/actions";
import { outcomeOf } from "../../../test/navigation";
import { signInAs, signOut } from "../../../test/session";

// The session normally comes from the request's cookie. Here it's a mock that
// each test sets with signInAs() or signOut(). Everything else, the database
// included, is real.
jest.mock("next-auth", () => ({
  __esModule: true,
  ...jest.requireActual("next-auth"),
  getServerSession: jest.fn(),
}));

// createGroup(previousState, formData) is the create-group form's server
// action. It goes through userAction() (src/lib/actions.ts). When it works,
// it creates the group, makes the creator its owner and redirects to the
// group's page. Otherwise it returns the wrapper's failure result.

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value);
  }
  return data;
}

async function counts() {
  return {
    groups: await Group.countDocuments(),
    memberships: await Membership.countDocuments(),
  };
}

// The one audit event the call under test wrote, with ids as strings.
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

let sam: SessionUser;

beforeAll(async () => {
  await dbConnect();
  await Membership.init();
  const user = await User.create({
    name: "Sam Lee",
    email: "sam@example.com",
    passwordHash: "not-a-real-hash",
  });
  sam = { id: user._id.toString(), name: user.name, email: user.email };
});

beforeEach(async () => {
  // Audit events can't be deleted through the model, so empty the collection
  // through the database driver.
  await AuditEvent.collection.deleteMany({});
  signInAs(sam);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("createGroup", () => {
  it("creates the group and makes the creator its owner", async () => {
    await outcomeOf(createGroup(null, form({ name: "Climbing club" })));

    const groups = await Group.find({ name: "Climbing club" }).lean();
    expect(groups).toHaveLength(1);

    const memberships = await Membership.find({ group: groups[0]._id }).lean();
    expect(memberships).toHaveLength(1);
    expect(memberships[0].user.toString()).toBe(sam.id);
    expect(memberships[0].role).toBe("owner");
  });

  it("sends the creator to the new group's page", async () => {
    const outcome = await outcomeOf(createGroup(null, form({ name: "Book club" })));

    const group = await Group.findOne({ name: "Book club" }).lean();
    expect(outcome).toEqual({ redirect: `/groups/${group?._id.toString()}` });
  });

  it("records one group.create event, filed under the new group", async () => {
    await outcomeOf(createGroup(null, form({ name: "Running club" })));

    const group = await Group.findOne({ name: "Running club" }).lean();
    const groupId = group?._id.toString();
    expect(await theAuditEvent()).toEqual({
      actor: sam.id,
      group: groupId,
      action: "group.create",
      target: { type: "group", id: groupId },
      outcome: "success",
      reason: null,
    });
  });

  it("trims the name before saving it", async () => {
    await outcomeOf(createGroup(null, form({ name: "  Chess club  " })));

    expect(await Group.countDocuments({ name: "Chess club" })).toBe(1);
  });

  it("accepts a name of exactly 60 characters, not counting spaces around it", async () => {
    const name = "b".repeat(60);

    const outcome = await outcomeOf(createGroup(null, form({ name: `  ${name}  ` })));

    expect(outcome).toEqual({ redirect: expect.stringMatching(/^\/groups\//) });
    expect(await Group.countDocuments({ name })).toBe(1);
  });

  it.each([
    ["empty", ""],
    ["only spaces", "   "],
    ["longer than 60 characters", "a".repeat(61)],
  ])("rejects a name that's %s, and creates nothing", async (_case, name) => {
    const before = await counts();

    const result = await createGroup(null, form({ name }));

    expect(result).toEqual({
      ok: false,
      code: "INVALID_INPUT",
      message: expect.any(String),
      fieldErrors: { name: [expect.any(String)] },
      values: { name },
    });
    expect(await counts()).toEqual(before);
    expect(await theAuditEvent()).toEqual({
      actor: sam.id,
      group: null,
      action: "group.create",
      target: null,
      outcome: "rejected",
      reason: "INVALID_INPUT",
    });
  });

  it("rejects a form with no name in it, and creates nothing", async () => {
    const before = await counts();

    const result = await createGroup(null, form({}));

    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { name: [expect.any(String)] },
    });
    expect(await counts()).toEqual(before);
  });

  it("denies a signed-out caller, and creates nothing", async () => {
    signOut();
    const before = await counts();

    const result = await createGroup(null, form({ name: "Sneaky club" }));

    expect(result).toMatchObject({ ok: false, code: "NOT_SIGNED_IN" });
    expect(await counts()).toEqual(before);
    expect(await theAuditEvent()).toEqual({
      actor: null,
      group: null,
      action: "group.create",
      target: null,
      outcome: "denied",
      reason: "NOT_SIGNED_IN",
    });
  });

  it("removes the group again if the owner membership can't be saved", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest
      .spyOn(Membership, "create")
      .mockRejectedValueOnce(new Error("Database unavailable"));
    const before = await counts();

    const result = await createGroup(null, form({ name: "Ownerless club" }));

    expect(result).toMatchObject({ ok: false, code: "INTERNAL_ERROR" });
    expect(JSON.stringify(result)).not.toContain("Database unavailable");
    expect(await counts()).toEqual(before);
    expect(await theAuditEvent()).toMatchObject({
      actor: sam.id,
      action: "group.create",
      outcome: "error",
      reason: "INTERNAL_ERROR",
    });
  });
});
