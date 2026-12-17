import mongoose from "mongoose";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import {
  type GroupContext,
  groupAction,
  Refused,
  type UserContext,
  userAction,
} from "@/lib/actions";
import { requireMembership } from "@/lib/groups";
import dbConnect from "@/lib/mongodb";
import { AuditEvent } from "@/models/AuditEvent";
import { Group } from "@/models/Group";
import { Membership, type Role } from "@/models/Membership";
import { User } from "@/models/User";
import { outcomeOf } from "../../test/navigation";
import { signInAs, signOut } from "../../test/session";

// The session is a mock that each test sets with signInAs() or signOut().
// Everything else, the database included, is real.
jest.mock("next-auth", () => ({
  __esModule: true,
  ...jest.requireActual("next-auth"),
  getServerSession: jest.fn(),
}));

// The wrapper is tested on its own, with two small actions that exist only
// here. Their bodies are mocks, so a test can see whether they ran.

const NOTE_ID = new mongoose.Types.ObjectId().toString();

// A group action: owners and members may add a note of 1 to 20 characters.
// Viewers may not.
const addNoteBody = jest.fn(
  async ({ note }: { note: string }, { setTarget }: GroupContext) => {
    setTarget("note", NOTE_ID);
    return { saved: note };
  },
);
const addNote = groupAction({
  name: "test.add-note",
  roles: ["owner", "member"],
  schema: z.object({
    note: z.string().trim().min(1, "Write a note.").max(20, "Keep it to 20 characters."),
  }),
  run: addNoteBody,
});

// A user action, outside any group, like creating a group.
const startBody = jest.fn(
  async ({ title }: { title: string }, { setGroup, setTarget }: UserContext) => {
    setGroup(groupId);
    setTarget("group", groupId);
    return { title };
  },
);
const start = userAction({
  name: "test.start",
  schema: z.object({ title: z.string().trim().min(1, "Give it a title.") }),
  run: startBody,
});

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

let olive: SessionUser; // owner
let max: SessionUser; // member
let vic: SessionUser; // viewer
let otto: SessionUser; // not in the group
let groupId: string;

beforeAll(async () => {
  await dbConnect();
  [olive, max, vic, otto] = await Promise.all(
    ["Olive", "Max", "Vic", "Otto"].map(createUser),
  );
  const group = await Group.create({ name: "Climbing club" });
  groupId = group._id.toString();
  const roles: [SessionUser, Role][] = [
    [olive, "owner"],
    [max, "member"],
    [vic, "viewer"],
  ];
  await Membership.create(
    roles.map(([user, role]) => ({ user: user.id, group: groupId, role })),
  );
});

beforeEach(async () => {
  // Every test starts with no audit events. The model refuses deletes (see
  // AuditEvent.ts), so the tests empty the collection through the database
  // driver instead.
  await AuditEvent.collection.deleteMany({});

  // Forget the calls the previous test made.
  addNoteBody.mockClear();
  startBody.mockClear();

  signInAs(max);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("groupAction", () => {
  it.each([
    ["an owner", () => olive, "owner"],
    ["a member", () => max, "member"],
  ])("runs the action for %s, and records the success", async (_who, user, role) => {
    signInAs(user());

    const result = await addNote(null, form({ groupId, note: "  Ropes checked  " }));

    expect(result).toEqual({ ok: true, data: { saved: "Ropes checked" } });
    expect(addNoteBody).toHaveBeenCalledTimes(1);
    expect(addNoteBody).toHaveBeenCalledWith(
      { note: "Ropes checked" },
      expect.objectContaining({
        user: user(),
        group: { id: groupId, name: "Climbing club" },
        role,
      }),
    );
    expect(await theAuditEvent()).toEqual({
      actor: user().id,
      group: groupId,
      action: "test.add-note",
      target: { type: "note", id: NOTE_ID },
      outcome: "success",
      reason: null,
    });
  });

  it("denies a signed-out call, and doesn't run the action", async () => {
    signOut();

    const result = await addNote(null, form({ groupId, note: "Hello" }));

    expect(result).toEqual({
      ok: false,
      code: "NOT_SIGNED_IN",
      message: expect.any(String),
      values: { groupId, note: "Hello" },
    });
    expect(addNoteBody).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toEqual({
      actor: null,
      group: groupId,
      action: "test.add-note",
      target: null,
      outcome: "denied",
      reason: "NOT_SIGNED_IN",
    });
  });

  it("denies someone who isn't a member of the group, and doesn't run the action", async () => {
    signInAs(otto);

    const result = await addNote(null, form({ groupId, note: "Hello" }));

    expect(result).toMatchObject({ ok: false, code: "NOT_MEMBER" });
    expect(addNoteBody).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toEqual({
      actor: otto.id,
      group: groupId,
      action: "test.add-note",
      target: null,
      outcome: "denied",
      reason: "NOT_MEMBER",
    });
  });

  it("answers a group that doesn't exist exactly as it answers a group you're not in", async () => {
    signInAs(otto);
    const madeUpId = new mongoose.Types.ObjectId().toString();

    const notIn = await addNote(null, form({ groupId, note: "Hello" }));
    await AuditEvent.collection.deleteMany({});
    const missing = await addNote(null, form({ groupId: madeUpId, note: "Hello" }));

    expect(missing).toEqual({ ...notIn, values: { groupId: madeUpId, note: "Hello" } });
    expect(addNoteBody).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toMatchObject({
      group: madeUpId,
      outcome: "denied",
      reason: "NOT_MEMBER",
    });
  });

  it.each([
    ["isn't a valid id", { groupId: "not-a-real-id", note: "Hello" }],
    ["is missing", { note: "Hello" }],
  ])("denies a call whose group id %s", async (_case, fields) => {
    const result = await addNote(null, form(fields));

    expect(result).toMatchObject({ ok: false, code: "NOT_MEMBER" });
    expect(addNoteBody).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toMatchObject({
      actor: max.id,
      group: null,
      outcome: "denied",
      reason: "NOT_MEMBER",
    });
  });

  it("denies a member whose role isn't allowed, and doesn't run the action", async () => {
    signInAs(vic);

    const result = await addNote(null, form({ groupId, note: "Hello" }));

    expect(result).toMatchObject({ ok: false, code: "ROLE_NOT_ALLOWED" });
    expect(addNoteBody).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toEqual({
      actor: vic.id,
      group: groupId,
      action: "test.add-note",
      target: null,
      outcome: "denied",
      reason: "ROLE_NOT_ALLOWED",
    });
  });

  it("rejects invalid input with an error for each field, and doesn't run the action", async () => {
    const result = await addNote(
      null,
      // Next.js adds fields like the last one to real form submissions.
      form({ groupId, note: "   ", $ACTION_ID_0123: "" }),
    );

    expect(result).toEqual({
      ok: false,
      code: "INVALID_INPUT",
      message: expect.any(String),
      fieldErrors: { note: ["Write a note."] },
      values: { groupId, note: "   " },
    });
    expect(addNoteBody).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toEqual({
      actor: max.id,
      group: groupId,
      action: "test.add-note",
      target: null,
      outcome: "rejected",
      reason: "INVALID_INPUT",
    });
  });

  it("checks membership before input, so an outsider learns nothing about the fields", async () => {
    signInAs(otto);

    const result = await addNote(null, form({ groupId, note: "" }));

    expect(result).toMatchObject({ ok: false, code: "NOT_MEMBER" });
    expect(result).not.toHaveProperty("fieldErrors.note");
  });

  it("turns an unexpected error into a message that gives nothing away", async () => {
    const logged = jest.spyOn(console, "error").mockImplementation(() => {});
    addNoteBody.mockImplementationOnce(async (_input, { setTarget }) => {
      setTarget("note", NOTE_ID);
      throw new Error(
        "E11000 duplicate key error collection: loandesk.notes index: secret_1",
      );
    });

    const result = await addNote(null, form({ groupId, note: "Hello" }));

    expect(result).toEqual({
      ok: false,
      code: "INTERNAL_ERROR",
      message: expect.any(String),
      values: { groupId, note: "Hello" },
    });
    expect(JSON.stringify(result)).not.toMatch(/E11000|loandesk|secret_1/);
    expect(await theAuditEvent()).toEqual({
      actor: max.id,
      group: groupId,
      action: "test.add-note",
      target: { type: "note", id: NOTE_ID },
      outcome: "error",
      reason: "INTERNAL_ERROR",
    });
    // The details aren't lost: they go to the server's log.
    expect(logged).toHaveBeenCalledWith(expect.any(String), expect.any(Error));
  });

  it("fails closed when the membership check itself fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest.spyOn(Membership, "findOne").mockImplementationOnce(() => {
      throw new Error("connection reset");
    });

    const result = await addNote(null, form({ groupId, note: "Hello" }));

    expect(result).toMatchObject({ ok: false, code: "INTERNAL_ERROR" });
    expect(addNoteBody).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toMatchObject({
      actor: max.id,
      group: groupId,
      outcome: "error",
      reason: "INTERNAL_ERROR",
    });
  });

  it.each([
    ["rejected", "NOTE_TAKEN", "That note already exists."],
    ["denied", "NOT_AUTHOR", "Only the note's author can do that."],
  ] as const)(
    "passes on a rule of the action's own that says no (%s)",
    async (outcome, code, message) => {
      addNoteBody.mockRejectedValueOnce(new Refused(outcome, code, message));

      const result = await addNote(null, form({ groupId, note: "Hello" }));

      expect(result).toEqual({
        ok: false,
        code,
        message,
        values: { groupId, note: "Hello" },
      });
      expect(await theAuditEvent()).toMatchObject({
        actor: max.id,
        group: groupId,
        outcome,
        reason: code,
      });
    },
  );

  it("never puts what the user typed in the audit event", async () => {
    await addNote(null, form({ groupId, note: "s3cret-t0ken" }));

    const stored = await AuditEvent.collection.find().toArray();
    expect(stored).toHaveLength(1);
    expect(JSON.stringify(stored)).not.toContain("s3cret-t0ken");
  });

  it("still returns the action's result if the audit event can't be written", async () => {
    const logged = jest.spyOn(console, "error").mockImplementation(() => {});
    jest
      .spyOn(AuditEvent, "create")
      .mockRejectedValueOnce(new Error("Database unavailable"));

    const result = await addNote(null, form({ groupId, note: "Hello" }));

    expect(result).toEqual({ ok: true, data: { saved: "Hello" } });
    expect(addNoteBody).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledWith(expect.any(String), expect.any(Error));
    expect(await AuditEvent.countDocuments()).toBe(0);
  });

  it("agrees with the group pages about who is a member", async () => {
    for (const user of [olive, max, vic, otto]) {
      signInAs(user);
      const page = await outcomeOf(requireMembership(groupId));
      const action = await addNote(null, form({ groupId, note: "Hello" }));

      const pageSaysOutsider = "notFound" in page;
      const actionSaysOutsider = !action.ok && action.code === "NOT_MEMBER";
      expect({ user: user.name, outsider: actionSaysOutsider }).toEqual({
        user: user.name,
        outsider: pageSaysOutsider,
      });
    }
  });
});

describe("userAction", () => {
  it("runs the action for any signed-in user, and records the group and target it reports", async () => {
    signInAs(otto);

    const result = await start(null, form({ title: "  New club  " }));

    expect(result).toEqual({ ok: true, data: { title: "New club" } });
    expect(startBody).toHaveBeenCalledWith(
      { title: "New club" },
      expect.objectContaining({ user: otto }),
    );
    expect(await theAuditEvent()).toEqual({
      actor: otto.id,
      group: groupId,
      action: "test.start",
      target: { type: "group", id: groupId },
      outcome: "success",
      reason: null,
    });
  });

  it("denies a signed-out call, and doesn't run the action", async () => {
    signOut();

    const result = await start(null, form({ title: "New club" }));

    expect(result).toMatchObject({ ok: false, code: "NOT_SIGNED_IN" });
    expect(startBody).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toEqual({
      actor: null,
      group: null,
      action: "test.start",
      target: null,
      outcome: "denied",
      reason: "NOT_SIGNED_IN",
    });
  });

  it("rejects invalid input, and doesn't run the action", async () => {
    const result = await start(null, form({ title: "" }));

    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { title: ["Give it a title."] },
    });
    expect(startBody).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toMatchObject({
      actor: max.id,
      outcome: "rejected",
      reason: "INVALID_INPUT",
    });
  });
});
