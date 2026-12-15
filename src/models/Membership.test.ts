import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { Membership } from "@/models/Membership";

// A membership says that one user belongs to one group, and in which role.
// The database itself must refuse a second membership for the same user and
// group, so no bug or race in the app can create one.

function newId() {
  return new mongoose.Types.ObjectId();
}

beforeAll(async () => {
  await dbConnect();
  // Builds the indexes, including the unique one on user and group, before
  // any test relies on them.
  await Membership.init();
});

describe("Membership model", () => {
  it("stores the user, the group and the role", async () => {
    const user = newId();
    const group = newId();

    await Membership.create({ user, group, role: "owner" });

    const saved = await Membership.findOne({ user, group }).lean();
    expect(saved?.role).toBe("owner");
    expect(saved?.createdAt).toBeInstanceOf(Date);
  });

  it.each(["owner", "member", "viewer"] as const)("accepts the role %s", async (role) => {
    await expect(
      Membership.create({ user: newId(), group: newId(), role }),
    ).resolves.toBeDefined();
  });

  it("rejects any other role", async () => {
    // TypeScript wouldn't let the app pass "admin", but the database must
    // refuse it too, so the test goes around the types.
    const data: Record<string, unknown> = {
      user: newId(),
      group: newId(),
      role: "admin",
    };

    await expect(Membership.create(data)).rejects.toBeInstanceOf(
      mongoose.Error.ValidationError,
    );
  });

  it.each(["user", "group", "role"] as const)("requires %s", async (field) => {
    const data: Record<string, unknown> = {
      user: newId(),
      group: newId(),
      role: "member",
    };
    delete data[field];

    await expect(Membership.create(data)).rejects.toBeInstanceOf(
      mongoose.Error.ValidationError,
    );
  });

  it("rejects a second membership for the same user and group, even with another role", async () => {
    const user = newId();
    const group = newId();
    await Membership.create({ user, group, role: "owner" });

    await expect(
      Membership.create({ user, group, role: "viewer" }),
    ).rejects.toMatchObject({ code: 11000 });
    expect(await Membership.countDocuments({ user, group })).toBe(1);
  });

  it("keeps one membership when two for the same user and group are saved at once", async () => {
    const user = newId();
    const group = newId();

    const results = await Promise.allSettled([
      Membership.create({ user, group, role: "member" }),
      Membership.create({ user, group, role: "member" }),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(await Membership.countDocuments({ user, group })).toBe(1);
  });

  it("lets one user join several groups, and one group have several users", async () => {
    const sam = newId();
    const alex = newId();
    const climbing = newId();
    const books = newId();

    await Membership.create([
      { user: sam, group: climbing, role: "owner" },
      { user: sam, group: books, role: "viewer" },
      { user: alex, group: climbing, role: "member" },
    ]);

    expect(await Membership.countDocuments({ user: sam })).toBe(2);
    expect(await Membership.countDocuments({ group: climbing })).toBe(2);
  });
});
