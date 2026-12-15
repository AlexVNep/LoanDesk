import type { SessionUser } from "@/lib/auth";
import dbConnect from "@/lib/mongodb";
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
// action. When it works, it creates the group, makes the creator its owner and
// redirects to the group's page. When the name is invalid, it returns
// { error, name }: the message to show, and the name as it was typed so the
// form can keep it.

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

beforeEach(() => {
  signInAs(sam);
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

    expect(result).toEqual({ error: expect.any(String), name });
    expect(await counts()).toEqual(before);
  });

  it("rejects a form with no name in it, and creates nothing", async () => {
    const before = await counts();

    const result = await createGroup(null, form({}));

    expect(result).toEqual({ error: expect.any(String), name: "" });
    expect(await counts()).toEqual(before);
  });

  it("sends a signed-out caller to sign in, and creates nothing", async () => {
    signOut();
    const before = await counts();

    const outcome = await outcomeOf(createGroup(null, form({ name: "Sneaky club" })));

    expect(outcome).toEqual({ redirect: "/signin" });
    expect(await counts()).toEqual(before);
  });

  it("removes the group again if the owner membership can't be saved", async () => {
    const before = await counts();
    const create = jest
      .spyOn(Membership, "create")
      .mockRejectedValueOnce(new Error("Database unavailable"));

    try {
      await expect(
        createGroup(null, form({ name: "Ownerless club" })),
      ).rejects.toThrow("Database unavailable");
    } finally {
      create.mockRestore();
    }

    expect(await counts()).toEqual(before);
  });
});
