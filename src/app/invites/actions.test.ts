import mongoose from "mongoose";
import { refresh } from "next/cache";
import { acceptInvite, createInvite, revokeInvite } from "@/app/invites/actions";
import { signUp } from "@/app/signup/actions";
import type { SessionUser } from "@/lib/auth";
import { clock } from "@/lib/clock";
import { hashInviteToken, newInviteToken } from "@/lib/invites";
import dbConnect from "@/lib/mongodb";
import { AuditEvent } from "@/models/AuditEvent";
import { Group } from "@/models/Group";
import { Invite, type InviteStatus } from "@/models/Invite";
import { Membership, type Role } from "@/models/Membership";
import { User } from "@/models/User";
import { outcomeOf } from "../../../test/navigation";
import { signInAs, signOut } from "../../../test/session";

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

// The current time comes from clock.now(). Each test starts at T0, and the
// expiry tests move it on.
const T0 = new Date("2027-01-01T09:00:00.000Z");
const SECOND = 1000;
const DAY = 24 * 60 * 60 * SECOND;

function setNow(date: Date) {
  jest.spyOn(clock, "now").mockReturnValue(date);
}

function after(milliseconds: number): Date {
  return new Date(T0.getTime() + milliseconds);
}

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
let max: SessionUser; // member
let vic: SessionUser; // viewer
let bea: SessionUser; // owner of the book club, not in the climbing club
let ann: SessionUser; // has an account, in no group: the usual invitee
let otto: SessionUser; // has an account, in no group
let clubId: string;
let bookClubId: string;

beforeAll(async () => {
  await dbConnect();
  // The unique indexes must exist before the tests that rely on them run.
  await Promise.all([Invite.init(), Membership.init(), User.init()]);

  [olive, max, vic, bea, ann, otto] = await Promise.all(
    ["Olive", "Max", "Vic", "Bea", "Ann", "Otto"].map(createUser),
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
    [bea, bookClubId, "owner"],
  ];
  await Membership.create(
    members.map(([user, group, role]) => ({ user: user.id, group, role })),
  );
});

beforeEach(async () => {
  await Invite.deleteMany({});
  // The AuditEvent model refuses deletes, so empty it through the driver.
  await AuditEvent.collection.deleteMany({});
  // Remove the memberships that accepted invites made. The groups' own
  // members stay.
  await Membership.deleteMany({ user: { $nin: [olive, max, vic, bea].map((u) => u.id) } });
  jest.mocked(refresh).mockClear();
  setNow(T0);
  signInAs(olive);
});

afterEach(() => {
  jest.restoreAllMocks();
});

// Saves an invite straight to the database, with no action and no audit
// event, and returns its id and the token for its link.
async function saveInvite(
  fields: {
    group?: string;
    email?: string;
    role?: "member" | "viewer";
    status?: InviteStatus;
    expiresAt?: Date;
  } = {},
): Promise<{ id: string; token: string }> {
  const token = newInviteToken();
  const invite = await Invite.create({
    group: fields.group ?? clubId,
    email: fields.email ?? ann.email,
    role: fields.role ?? "member",
    tokenHash: hashInviteToken(token),
    invitedBy: olive.id,
    expiresAt: fields.expiresAt ?? after(7 * DAY),
    status: fields.status ?? "pending",
  });
  return { id: invite._id.toString(), token };
}

async function statusOf(inviteId: string): Promise<InviteStatus | undefined> {
  return (await Invite.findById(inviteId).lean())?.status;
}

async function roleIn(groupId: string, user: SessionUser): Promise<Role | null> {
  const membership = await Membership.findOne({ user: user.id, group: groupId }).lean();
  return membership?.role ?? null;
}

// The token at the end of an invite link.
function tokenIn(link: string): string {
  return new URL(link).pathname.split("/").at(-1) ?? "";
}

describe("createInvite", () => {
  // Olive, the owner, invites Ann as a member, unless a test says otherwise.
  function invite(fields: Record<string, string> = {}) {
    return createInvite(
      null,
      form({ groupId: clubId, email: ann.email, role: "member", ...fields }),
    );
  }

  it.each(["member", "viewer"] as const)(
    "lets an owner invite someone as a %s",
    async (role) => {
      const result = await invite({ role });

      expect(result).toEqual({
        ok: true,
        data: {
          link: expect.stringMatching(
            /^http:\/\/localhost:3000\/invites\/[A-Za-z0-9_-]{43}$/,
          ),
        },
      });
      const invites = await Invite.find().lean();
      expect(invites).toHaveLength(1);
      expect(invites[0]).toMatchObject({ email: ann.email, role, status: "pending" });
      expect(invites[0].group.toString()).toBe(clubId);
      expect(invites[0].invitedBy.toString()).toBe(olive.id);
    },
  );

  it("makes the invite expire exactly 7 days after it's created", async () => {
    await invite();

    const [stored] = await Invite.find().lean();
    expect(stored.expiresAt).toEqual(after(7 * DAY));
  });

  it("puts a random token in the link, and stores only its hash", async () => {
    const result = await invite();

    const token = tokenIn(result?.ok ? result.data.link : "");
    const [stored] = await Invite.find().lean();
    expect(stored.tokenHash).toBe(hashInviteToken(token));
    expect(JSON.stringify(stored)).not.toContain(token);
    expect(token).not.toContain(stored._id.toString());
  });

  it("gives every invite a different token", async () => {
    const first = await invite({ email: "cal@example.com" });
    const second = await invite({ email: "dee@example.com" });

    expect(first?.ok && second?.ok).toBe(true);
    if (first?.ok && second?.ok) {
      expect(tokenIn(first.data.link)).not.toBe(tokenIn(second.data.link));
    }
  });

  it("writes an invite.create success event for the group, with the invite as its target", async () => {
    await invite();

    const [stored] = await Invite.find().lean();
    expect(await theAuditEvent()).toEqual({
      actor: olive.id,
      group: clubId,
      action: "invite.create",
      target: { type: "invite", id: stored._id.toString() },
      outcome: "success",
      reason: null,
    });
  });

  it("refreshes the page, so the new invite shows in the pending list", async () => {
    await invite();

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("trims and lowercases the email, as sign-up does", async () => {
    await invite({ email: "  Ann@Example.COM " });

    const [stored] = await Invite.find().lean();
    expect(stored.email).toBe("ann@example.com");
  });

  it.each([
    ["an empty email", ""],
    ["an email without an @", "ann.example.com"],
    ["an email without a domain", "ann@"],
  ])("rejects %s with sign-up's message", async (_description, email) => {
    const result = await invite({ email });

    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { email: ["Enter a valid email address."] },
      values: { email },
    });
    expect(await Invite.countDocuments()).toBe(0);
    expect(refresh).not.toHaveBeenCalled();
    expect(await theAuditEvent()).toMatchObject({
      action: "invite.create",
      outcome: "rejected",
      reason: "INVALID_INPUT",
    });
  });

  it.each(["owner", "admin", ""])("rejects the role %p", async (role) => {
    const result = await invite({ role });

    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { role: ["Choose member or viewer."] },
    });
    expect(await Invite.countDocuments()).toBe(0);
  });

  it("rejects a form with no role", async () => {
    const result = await createInvite(
      null,
      form({ groupId: clubId, email: ann.email }),
    );

    expect(result).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
      fieldErrors: { role: [expect.any(String)] },
    });
    expect(await Invite.countDocuments()).toBe(0);
  });

  it.each([
    ["member", () => max],
    ["viewer", () => vic],
  ])("doesn't let a %s create invites", async (_role, user) => {
    signInAs(user());

    const result = await invite();

    expect(result).toMatchObject({ ok: false, code: "ROLE_NOT_ALLOWED" });
    expect(await Invite.countDocuments()).toBe(0);
    expect(await theAuditEvent()).toMatchObject({
      actor: user().id,
      group: clubId,
      action: "invite.create",
      outcome: "denied",
      reason: "ROLE_NOT_ALLOWED",
    });
  });

  it("treats someone outside the group as if it doesn't exist", async () => {
    signInAs(bea);

    const result = await invite();

    expect(result).toMatchObject({ ok: false, code: "NOT_MEMBER" });
    expect(await Invite.countDocuments()).toBe(0);
  });

  it("doesn't let a signed-out visitor create invites", async () => {
    signOut();

    const result = await invite();

    expect(result).toMatchObject({ ok: false, code: "NOT_SIGNED_IN" });
    expect(await Invite.countDocuments()).toBe(0);
  });

  it.each([
    ["a member", "max@example.com"],
    ["a viewer", "vic@example.com"],
    ["the owner", "olive@example.com"],
    ["a member, typed differently", "  MAX@Example.com "],
  ])("rejects inviting %s", async (_description, email) => {
    const result = await invite({ email });

    expect(result).toMatchObject({
      ok: false,
      code: "ALREADY_MEMBER",
      message: "That person is already a member of this group.",
    });
    expect(await Invite.countDocuments()).toBe(0);
    expect(await theAuditEvent()).toMatchObject({
      action: "invite.create",
      outcome: "rejected",
      reason: "ALREADY_MEMBER",
    });
  });

  it("allows inviting someone who is in another group but not this one", async () => {
    const result = await invite({ email: bea.email });

    expect(result?.ok).toBe(true);
  });

  it("rejects an email that already has a pending invite to this group", async () => {
    await invite();
    await AuditEvent.collection.deleteMany({});

    const result = await invite({ role: "viewer" });

    expect(result).toMatchObject({ ok: false, code: "ALREADY_INVITED" });
    expect(await Invite.countDocuments()).toBe(1);
    expect(await theAuditEvent()).toMatchObject({
      action: "invite.create",
      outcome: "rejected",
      reason: "ALREADY_INVITED",
    });
  });

  it("allows a new invite once the pending one has been revoked", async () => {
    const { id } = await saveInvite();
    await revokeInvite(null, form({ groupId: clubId, inviteId: id }));

    const result = await invite();

    expect(result?.ok).toBe(true);
    const statuses = (await Invite.find().lean()).map((i) => i.status).sort();
    expect(statuses).toEqual(["pending", "revoked"]);
  });

  it("allows a new invite once the pending one has expired, and marks the old one expired", async () => {
    await invite();
    setNow(after(7 * DAY));

    const result = await invite();

    expect(result?.ok).toBe(true);
    const statuses = (await Invite.find().lean()).map((i) => i.status).sort();
    expect(statuses).toEqual(["expired", "pending"]);
  });

  it("allows an email that has a pending invite to another group", async () => {
    await saveInvite({ group: bookClubId });

    const result = await invite();

    expect(result?.ok).toBe(true);
  });

  it("creates one invite when the same email is invited twice at the same moment", async () => {
    const results = await Promise.all([invite(), invite()]);

    const codes = results.map((result) => (result?.ok ? "ok" : result?.code)).sort();
    expect(codes).toEqual(["ALREADY_INVITED", "ok"]);
    expect(await Invite.countDocuments()).toBe(1);
  });
});

describe("revokeInvite", () => {
  function revoke(inviteId: string, groupId = clubId) {
    return revokeInvite(null, form({ groupId, inviteId }));
  }

  it("lets an owner revoke a pending invite", async () => {
    const { id } = await saveInvite();

    const result = await revoke(id);

    expect(result).toEqual({ ok: true, data: { inviteId: id } });
    expect(await statusOf(id)).toBe("revoked");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(await theAuditEvent()).toEqual({
      actor: olive.id,
      group: clubId,
      action: "invite.revoke",
      target: { type: "invite", id },
      outcome: "success",
      reason: null,
    });
  });

  it.each([
    ["used", "INVITE_USED", "This invite has already been used."],
    ["revoked", "INVITE_REVOKED", "This invite has been revoked."],
  ] as const)(
    "rejects revoking an invite that's %s",
    async (status, code, message) => {
      const { id } = await saveInvite({ status });

      const result = await revoke(id);

      expect(result).toMatchObject({ ok: false, code, message });
      expect(await statusOf(id)).toBe(status);
      expect(refresh).not.toHaveBeenCalled();
      expect(await theAuditEvent()).toMatchObject({
        group: clubId,
        action: "invite.revoke",
        target: { type: "invite", id },
        outcome: "rejected",
        reason: code,
      });
    },
  );

  it("rejects revoking an invite that has expired", async () => {
    const { id } = await saveInvite({ expiresAt: T0 });

    const result = await revoke(id);

    expect(result).toMatchObject({
      ok: false,
      code: "INVITE_EXPIRED",
      message: "This invite has expired.",
    });
    expect(await statusOf(id)).toBe("pending");
  });

  it.each([
    ["member", () => max],
    ["viewer", () => vic],
  ])("doesn't let a %s revoke invites", async (_role, user) => {
    const { id } = await saveInvite();
    signInAs(user());

    const result = await revoke(id);

    expect(result).toMatchObject({ ok: false, code: "ROLE_NOT_ALLOWED" });
    expect(await statusOf(id)).toBe("pending");
    expect(await theAuditEvent()).toMatchObject({
      actor: user().id,
      outcome: "denied",
      reason: "ROLE_NOT_ALLOWED",
    });
  });

  it("can't revoke another group's invite, even with its id", async () => {
    const { id } = await saveInvite({ group: bookClubId });

    const result = await revoke(id);

    expect(result).toMatchObject({
      ok: false,
      code: "INVITE_NOT_FOUND",
      message: "This invite isn't valid.",
    });
    expect(await statusOf(id)).toBe("pending");
    expect(await theAuditEvent()).toMatchObject({
      group: clubId,
      target: null,
      outcome: "rejected",
      reason: "INVITE_NOT_FOUND",
    });
  });

  it("doesn't let the owner of another group revoke an invite to this one", async () => {
    const { id } = await saveInvite();
    signInAs(bea);

    const result = await revoke(id);

    expect(result).toMatchObject({ ok: false, code: "NOT_MEMBER" });
    expect(await statusOf(id)).toBe("pending");
  });

  it.each([
    ["a made-up id", new mongoose.Types.ObjectId().toString()],
    ["an id that isn't an ObjectId", "not-an-id"],
  ])("treats %s as not found", async (_description, inviteId) => {
    const result = await revoke(inviteId);

    expect(result).toMatchObject({ ok: false, code: "INVITE_NOT_FOUND" });
  });

  it("doesn't let a signed-out visitor revoke invites", async () => {
    const { id } = await saveInvite();
    signOut();

    const result = await revoke(id);

    expect(result).toMatchObject({ ok: false, code: "NOT_SIGNED_IN" });
    expect(await statusOf(id)).toBe("pending");
  });
});

describe("acceptInvite", () => {
  function accept(token: string) {
    return outcomeOf(acceptInvite(null, form({ token })));
  }

  beforeEach(() => {
    signInAs(ann);
  });

  it.each(["member", "viewer"] as const)(
    "makes the invitee a %s, marks the invite used and opens the group",
    async (role) => {
      const { id, token } = await saveInvite({ role });

      expect(await accept(token)).toEqual({ redirect: `/groups/${clubId}` });
      expect(await roleIn(clubId, ann)).toBe(role);
      expect(await statusOf(id)).toBe("used");
    },
  );

  it("writes an invite.accept success event filed under the group", async () => {
    const { id, token } = await saveInvite();

    await accept(token);

    expect(await theAuditEvent()).toEqual({
      actor: ann.id,
      group: clubId,
      action: "invite.accept",
      target: { type: "invite", id },
      outcome: "success",
      reason: null,
    });
  });

  it("works for someone who typed their email differently at sign-up", async () => {
    await signUp(
      null,
      form({ name: "Cal", email: "  CAL@Example.com ", password: "correct-horse" }),
    );
    const cal = await User.findOne({ email: "cal@example.com" }).lean();
    if (!cal) throw new Error("signUp didn't create Cal");
    signInAs(olive);
    const created = await createInvite(
      null,
      form({ groupId: clubId, email: "Cal@EXAMPLE.com  ", role: "member" }),
    );
    if (!created?.ok) throw new Error("createInvite failed");

    signInAs({ id: cal._id.toString(), name: cal.name, email: cal.email });
    const outcome = await accept(tokenIn(created.data.link));

    expect(outcome).toEqual({ redirect: `/groups/${clubId}` });
  });

  it("rejects someone signed in with a different email, and the invite still works for the right person", async () => {
    const { id, token } = await saveInvite();
    signInAs(otto);

    const outcome = await accept(token);

    expect(outcome).toEqual({
      returned: expect.objectContaining({ ok: false, code: "WRONG_EMAIL" }),
    });
    expect(await roleIn(clubId, otto)).toBeNull();
    expect(await statusOf(id)).toBe("pending");
    expect(await theAuditEvent()).toEqual({
      actor: otto.id,
      group: clubId,
      action: "invite.accept",
      target: { type: "invite", id },
      outcome: "denied",
      reason: "WRONG_EMAIL",
    });

    signInAs(ann);
    expect(await accept(token)).toEqual({ redirect: `/groups/${clubId}` });
    expect(await roleIn(clubId, ann)).toBe("member");
  });

  describe("at the 7-day mark", () => {
    // Olive invites Ann through createInvite at T0, so these tests check the
    // expiry time that createInvite really sets.
    async function inviteAnnAtT0(): Promise<string> {
      signInAs(olive);
      const result = await createInvite(
        null,
        form({ groupId: clubId, email: ann.email, role: "member" }),
      );
      if (!result?.ok) throw new Error("createInvite failed");
      await AuditEvent.collection.deleteMany({});
      signInAs(ann);
      return tokenIn(result.data.link);
    }

    it("accepts the invite one second before", async () => {
      const token = await inviteAnnAtT0();
      setNow(after(7 * DAY - SECOND));

      expect(await accept(token)).toEqual({ redirect: `/groups/${clubId}` });
    });

    it.each([
      ["exactly at", 0],
      ["one second after", SECOND],
    ])("rejects the invite %s", async (_when, offset) => {
      const token = await inviteAnnAtT0();
      setNow(after(7 * DAY + offset));

      const outcome = await accept(token);

      expect(outcome).toEqual({
        returned: expect.objectContaining({
          ok: false,
          code: "INVITE_EXPIRED",
          message: "This invite has expired.",
        }),
      });
      expect(await roleIn(clubId, ann)).toBeNull();
      expect(await theAuditEvent()).toMatchObject({
        group: clubId,
        outcome: "rejected",
        reason: "INVITE_EXPIRED",
      });
    });
  });

  it.each([
    ["used", "INVITE_USED", "This invite has already been used."],
    ["revoked", "INVITE_REVOKED", "This invite has been revoked."],
  ] as const)(
    "rejects an invite that's been %s, and says so",
    async (status, code, message) => {
      const { id, token } = await saveInvite({ status });

      const outcome = await accept(token);

      expect(outcome).toEqual({
        returned: expect.objectContaining({ ok: false, code, message }),
      });
      expect(await roleIn(clubId, ann)).toBeNull();
      expect(await theAuditEvent()).toMatchObject({
        group: clubId,
        target: { type: "invite", id },
        outcome: "rejected",
        reason: code,
      });
    },
  );

  it("rejects an unknown token with a general message", async () => {
    await saveInvite();

    const outcome = await accept(newInviteToken());

    expect(outcome).toEqual({
      returned: expect.objectContaining({
        ok: false,
        code: "INVITE_NOT_FOUND",
        message: "This invite isn't valid.",
      }),
    });
    expect(await Membership.countDocuments({ user: ann.id })).toBe(0);
    expect(await theAuditEvent()).toMatchObject({
      actor: ann.id,
      group: null,
      target: null,
      outcome: "rejected",
      reason: "INVITE_NOT_FOUND",
    });
  });

  it("gives one membership when the same invite is accepted twice", async () => {
    const { token } = await saveInvite();

    expect(await accept(token)).toEqual({ redirect: `/groups/${clubId}` });
    expect(await accept(token)).toEqual({
      returned: expect.objectContaining({ ok: false, code: "INVITE_USED" }),
    });
    expect(await Membership.countDocuments({ user: ann.id })).toBe(1);
  });

  // Five rather than two: with only two, the second request sometimes reads
  // the invite after the first has already marked it used, and then the
  // test doesn't really test two requests at once.
  it("gives one membership when the invite is accepted five times at the same moment", async () => {
    const { id, token } = await saveInvite();

    const outcomes = await Promise.all(
      Array.from({ length: 5 }, () => accept(token)),
    );

    const joined = outcomes.filter((outcome) => "redirect" in outcome);
    const refused = outcomes.filter((outcome) => !("redirect" in outcome));
    expect(joined).toEqual([{ redirect: `/groups/${clubId}` }]);
    expect(refused).toEqual(
      Array(4).fill({
        returned: expect.objectContaining({ ok: false, code: "INVITE_USED" }),
      }),
    );
    expect(await Membership.countDocuments({ user: ann.id })).toBe(1);
    expect(await statusOf(id)).toBe("used");
  });

  it("doesn't let a signed-out visitor accept", async () => {
    const { id, token } = await saveInvite();
    signOut();

    const outcome = await accept(token);

    expect(outcome).toEqual({
      returned: expect.objectContaining({ ok: false, code: "NOT_SIGNED_IN" }),
    });
    expect(await statusOf(id)).toBe("pending");
  });

  it("puts the invite back if the membership can't be saved, so it still works", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    jest
      .spyOn(Membership, "create")
      .mockRejectedValueOnce(new Error("Database unavailable"));
    const { id, token } = await saveInvite();

    const outcome = await accept(token);

    expect(outcome).toEqual({
      returned: expect.objectContaining({ ok: false, code: "INTERNAL_ERROR" }),
    });
    expect(JSON.stringify(outcome)).not.toContain("Database unavailable");
    expect(await statusOf(id)).toBe("pending");
    expect(await theAuditEvent()).toMatchObject({
      outcome: "error",
      reason: "INTERNAL_ERROR",
    });

    expect(await accept(token)).toEqual({ redirect: `/groups/${clubId}` });
  });

  it("never puts the token in an audit event", async () => {
    const { token } = await saveInvite();
    signInAs(otto);
    await accept(token);
    signInAs(ann);
    await accept(token);

    const events = await AuditEvent.find().lean();
    expect(events).toHaveLength(2);
    expect(JSON.stringify(events)).not.toContain(token);
  });
});
