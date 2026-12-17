import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { Invite } from "@/models/Invite";

// The Invite model on its own. What the app does with invites is tested in
// src/lib/invites.test.ts and src/app/invites/actions.test.ts.

const climbingClub = new mongoose.Types.ObjectId();
const bookClub = new mongoose.Types.ObjectId();
const olive = new mongoose.Types.ObjectId();

let count = 0;

// A valid invite, with a new email and token hash each time unless the test
// gives its own.
function invite(fields: Record<string, unknown> = {}): Record<string, unknown> {
  count += 1;
  return {
    group: climbingClub,
    email: `person${count}@example.com`,
    role: "member",
    tokenHash: `hash-${count}`,
    invitedBy: olive,
    expiresAt: new Date("2027-01-08T09:00:00.000Z"),
    ...fields,
  };
}

beforeAll(async () => {
  await dbConnect();
  // The unique indexes must exist before the tests that rely on them run.
  await Invite.init();
});

beforeEach(async () => {
  await Invite.deleteMany({});
});

describe("Invite", () => {
  it("stores a new invite as pending, with every field it was given", async () => {
    const created = await Invite.create(invite({ email: "ann@example.com" }));

    const stored = await Invite.findById(created._id).lean();
    expect(stored).toMatchObject({
      group: climbingClub,
      email: "ann@example.com",
      role: "member",
      invitedBy: olive,
      expiresAt: new Date("2027-01-08T09:00:00.000Z"),
      status: "pending",
    });
  });

  it("trims and lowercases the email, as User does", async () => {
    const created = await Invite.create(invite({ email: "  Ann@Example.COM " }));

    expect(created.email).toBe("ann@example.com");
  });

  it.each(["member", "viewer"])("accepts the role %s", async (role) => {
    await expect(Invite.create(invite({ role }))).resolves.toBeDefined();
  });

  it.each(["owner", "admin"])("rejects the role %s", async (role) => {
    await expect(Invite.create(invite({ role }))).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it.each(["used", "revoked", "expired"])("accepts the status %s", async (status) => {
    await expect(Invite.create(invite({ status }))).resolves.toBeDefined();
  });

  it("rejects any other status", async () => {
    await expect(Invite.create(invite({ status: "accepted" }))).rejects.toThrow(
      mongoose.Error.ValidationError,
    );
  });

  it.each(["group", "email", "role", "tokenHash", "invitedBy", "expiresAt"])(
    "requires %s",
    async (field) => {
      await expect(Invite.create(invite({ [field]: undefined }))).rejects.toThrow(
        mongoose.Error.ValidationError,
      );
    },
  );

  it("rejects a second pending invite for the same email to the same group", async () => {
    await Invite.create(invite({ email: "ann@example.com" }));

    await expect(
      Invite.create(invite({ email: "ANN@example.com" })),
    ).rejects.toMatchObject({ code: 11000 });
    expect(await Invite.countDocuments()).toBe(1);
  });

  it("lets one of two simultaneous invites for the same email through, not both", async () => {
    const results = await Promise.allSettled([
      Invite.create(invite({ email: "ann@example.com" })),
      Invite.create(invite({ email: "ann@example.com" })),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(await Invite.countDocuments()).toBe(1);
  });

  it("allows a pending invite for the same email to another group", async () => {
    await Invite.create(invite({ email: "ann@example.com" }));

    await expect(
      Invite.create(invite({ email: "ann@example.com", group: bookClub })),
    ).resolves.toBeDefined();
  });

  it.each(["used", "revoked", "expired"])(
    "allows a new pending invite once the earlier one is %s",
    async (status) => {
      await Invite.create(invite({ email: "ann@example.com", status }));

      await expect(
        Invite.create(invite({ email: "ann@example.com" })),
      ).resolves.toBeDefined();
    },
  );

  it("rejects two invites with the same token hash", async () => {
    await Invite.create(invite({ tokenHash: "same-hash" }));

    await expect(
      Invite.create(invite({ tokenHash: "same-hash", group: bookClub })),
    ).rejects.toMatchObject({ code: 11000 });
  });
});
