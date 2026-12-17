import { createHash } from "node:crypto";
import { clock } from "@/lib/clock";
import {
  findInviteByToken,
  hashInviteToken,
  INVITE_LIFETIME_MS,
  listPendingInvites,
  newInviteToken,
  stateOf,
} from "@/lib/invites";
import dbConnect from "@/lib/mongodb";
import { Group } from "@/models/Group";
import { Invite, type InviteStatus } from "@/models/Invite";
import { User } from "@/models/User";

// The helpers that read invites. The current time comes from clock.now(),
// which each test sets, so nothing depends on when the tests run.

const NOW = new Date("2027-01-01T09:00:00.000Z");
const SECOND = 1000;
const DAY = 24 * 60 * 60 * SECOND;

let climbingClubId: string;
let bookClubId: string;
let oliveId: string;
let beaId: string;

// Saves an invite and returns its token, which only the test knows: the
// database has only its hash.
async function saveInvite(
  fields: {
    group?: string;
    email?: string;
    role?: "member" | "viewer";
    status?: InviteStatus;
    expiresAt?: Date;
    invitedBy?: string;
  } = {},
): Promise<string> {
  const token = newInviteToken();
  await Invite.create({
    group: fields.group ?? climbingClubId,
    email: fields.email ?? "ann@example.com",
    role: fields.role ?? "member",
    tokenHash: hashInviteToken(token),
    invitedBy: fields.invitedBy ?? oliveId,
    expiresAt: fields.expiresAt ?? new Date(NOW.getTime() + 7 * DAY),
    status: fields.status ?? "pending",
  });
  return token;
}

beforeAll(async () => {
  await dbConnect();
  await Invite.init();
  const [olive, bea] = await User.create([
    { name: "Olive", email: "olive@example.com", passwordHash: "not-a-real-hash" },
    { name: "Bea", email: "bea@example.com", passwordHash: "not-a-real-hash" },
  ]);
  oliveId = olive._id.toString();
  beaId = bea._id.toString();
  const [climbingClub, bookClub] = await Group.create([
    { name: "Climbing club" },
    { name: "Book club" },
  ]);
  climbingClubId = climbingClub._id.toString();
  bookClubId = bookClub._id.toString();
});

beforeEach(async () => {
  await Invite.deleteMany({});
  jest.spyOn(clock, "now").mockReturnValue(NOW);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("newInviteToken", () => {
  it("makes a URL-safe token from 32 random bytes", () => {
    const token = newInviteToken();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("makes a different token every time", () => {
    const tokens = new Set(Array.from({ length: 1000 }, newInviteToken));

    expect(tokens.size).toBe(1000);
  });
});

describe("INVITE_LIFETIME_MS", () => {
  it("is 7 days", () => {
    expect(INVITE_LIFETIME_MS).toBe(7 * DAY);
  });
});

describe("hashInviteToken", () => {
  it("gives the SHA-256 hash of the token, which doesn't contain it", () => {
    const token = newInviteToken();
    const hash = hashInviteToken(token);

    expect(hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(hash).not.toContain(token);
  });
});

describe("stateOf", () => {
  const expiresAt = new Date(NOW.getTime() + 7 * DAY);

  it("says pending for a pending invite up to its expiry time", () => {
    const justBefore = new Date(expiresAt.getTime() - SECOND);

    expect(stateOf({ status: "pending", expiresAt }, justBefore)).toBe("pending");
  });

  it.each([
    ["at", 0],
    ["just after", SECOND],
  ])("says expired for a pending invite %s its expiry time", (_when, offset) => {
    const now = new Date(expiresAt.getTime() + offset);

    expect(stateOf({ status: "pending", expiresAt }, now)).toBe("expired");
  });

  it.each(["used", "revoked", "expired"] as const)(
    "says %s for an invite with that status, whatever the time",
    (status) => {
      expect(stateOf({ status, expiresAt }, NOW)).toBe(status);
    },
  );
});

describe("listPendingInvites", () => {
  it("lists the group's pending invites, soonest to expire first", async () => {
    await saveInvite({
      email: "ann@example.com",
      role: "member",
      expiresAt: new Date(NOW.getTime() + 6 * DAY),
    });
    await saveInvite({
      email: "cal@example.com",
      role: "viewer",
      expiresAt: new Date(NOW.getTime() + 2 * DAY),
      invitedBy: beaId,
    });

    const invites = await listPendingInvites(climbingClubId);

    expect(invites).toEqual([
      {
        id: expect.any(String),
        email: "cal@example.com",
        role: "viewer",
        invitedBy: "Bea",
        expiresAt: new Date(NOW.getTime() + 2 * DAY),
      },
      {
        id: expect.any(String),
        email: "ann@example.com",
        role: "member",
        invitedBy: "Olive",
        expiresAt: new Date(NOW.getTime() + 6 * DAY),
      },
    ]);
  });

  it("leaves out used, revoked and expired invites", async () => {
    await saveInvite({ email: "used@example.com", status: "used" });
    await saveInvite({ email: "revoked@example.com", status: "revoked" });
    await saveInvite({ email: "marked@example.com", status: "expired" });
    await saveInvite({
      email: "past@example.com",
      expiresAt: new Date(NOW.getTime() - SECOND),
    });
    await saveInvite({ email: "now@example.com", expiresAt: NOW });
    await saveInvite({ email: "pending@example.com" });

    const invites = await listPendingInvites(climbingClubId);

    expect(invites.map((invite) => invite.email)).toEqual(["pending@example.com"]);
  });

  it("leaves out other groups' invites", async () => {
    await saveInvite({ email: "ann@example.com", group: bookClubId });

    expect(await listPendingInvites(climbingClubId)).toEqual([]);
  });
});

describe("findInviteByToken", () => {
  it("gives the group's name, the role and the state, and not the email", async () => {
    const token = await saveInvite({ role: "viewer" });

    expect(await findInviteByToken(token)).toEqual({
      groupName: "Climbing club",
      role: "viewer",
      state: "pending",
    });
  });

  it.each(["used", "revoked", "expired"] as const)(
    "says when the invite is %s",
    async (status) => {
      const token = await saveInvite({ status });

      expect(await findInviteByToken(token)).toMatchObject({ state: status });
    },
  );

  it("says expired once the expiry time has passed", async () => {
    const token = await saveInvite();
    jest.spyOn(clock, "now").mockReturnValue(new Date(NOW.getTime() + 7 * DAY));

    expect(await findInviteByToken(token)).toMatchObject({ state: "expired" });
  });

  it.each([
    ["a made-up token", newInviteToken()],
    ["an empty token", ""],
  ])("gives null for %s", async (_description, token) => {
    await saveInvite();

    expect(await findInviteByToken(token)).toBeNull();
  });

  it("doesn't find an invite by its hash, which isn't the token", async () => {
    const token = await saveInvite();

    expect(await findInviteByToken(hashInviteToken(token))).toBeNull();
  });

  it("doesn't find an invite by its database id", async () => {
    await saveInvite();
    const [invite] = await Invite.find().lean();

    expect(await findInviteByToken(invite._id.toString())).toBeNull();
  });
});
