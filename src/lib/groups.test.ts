import mongoose from "mongoose";
import type { SessionUser } from "@/lib/auth";
import { listGroupsFor, requireMembership } from "@/lib/groups";
import dbConnect from "@/lib/mongodb";
import { Group } from "@/models/Group";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";
import { outcomeOf } from "../../test/navigation";
import { signInAs, signOut } from "../../test/session";

// The session normally comes from the request's cookie. Here it's a mock that
// each test sets with signInAs() or signOut(). Everything else, the database
// included, is real.
jest.mock("next-auth", () => ({
  __esModule: true,
  ...jest.requireActual("next-auth"),
  getServerSession: jest.fn(),
}));

// listGroupsFor(userId) lists the groups a user belongs to, for the "My
// groups" page.
//
// requireMembership(groupId) is the first thing every page under
// /groups/[groupId] calls. It returns the group and the current user's role in
// it. It sends a signed-out visitor to sign in. A group that doesn't exist and
// a group the user isn't in both give not-found, so nobody can find out which
// groups exist by trying ids.

type Role = "owner" | "member" | "viewer";

const users: Record<string, SessionUser> = {};
const groupIds: Record<string, string> = {};

async function makeUser(name: string): Promise<SessionUser> {
  const email = `${name.toLowerCase()}@example.com`;
  const user = await User.create({ name, email, passwordHash: "not-a-real-hash" });
  return { id: user._id.toString(), name, email };
}

async function makeGroup(name: string, members: [SessionUser, Role][]) {
  const group = await Group.create({ name });
  await Membership.create(
    members.map(([user, role]) => ({ user: user.id, group: group._id, role })),
  );
  return group._id.toString();
}

beforeAll(async () => {
  await dbConnect();
  await Membership.init();

  for (const name of ["Sam", "Alex", "Kim"]) {
    users[name] = await makeUser(name);
  }
  const { Sam, Alex, Kim } = users;

  groupIds["Climbing club"] = await makeGroup("Climbing club", [
    [Sam, "owner"],
    [Alex, "member"],
  ]);
  groupIds["Book club"] = await makeGroup("Book club", [
    [Alex, "owner"],
    [Sam, "viewer"],
  ]);
  groupIds["Chess club"] = await makeGroup("Chess club", [[Kim, "owner"]]);
});

describe("listGroupsFor", () => {
  it("lists each group the user is in, with their role in it, sorted by name", async () => {
    expect(await listGroupsFor(users.Sam.id)).toEqual([
      { id: groupIds["Book club"], name: "Book club", role: "viewer" },
      { id: groupIds["Climbing club"], name: "Climbing club", role: "owner" },
    ]);
  });

  it("leaves out groups the user isn't in", async () => {
    const names = (await listGroupsFor(users.Kim.id)).map((group) => group.name);

    expect(names).toEqual(["Chess club"]);
  });

  it("is empty for a user who isn't in any group", async () => {
    const newcomer = await makeUser("Jo");

    expect(await listGroupsFor(newcomer.id)).toEqual([]);
  });
});

describe("requireMembership", () => {
  it.each([
    ["Sam", "Climbing club", "owner"],
    ["Alex", "Climbing club", "member"],
    ["Sam", "Book club", "viewer"],
  ])("tells %s in %s that their role is %s", async (userName, groupName, role) => {
    signInAs(users[userName]);

    expect(await requireMembership(groupIds[groupName])).toEqual({
      group: { id: groupIds[groupName], name: groupName },
      role,
    });
  });

  it("is not found for a group the user isn't in", async () => {
    signInAs(users.Sam);

    const outcome = await outcomeOf(requireMembership(groupIds["Chess club"]));

    expect(outcome).toEqual({ notFound: true });
  });

  it("is not found for a group that doesn't exist", async () => {
    signInAs(users.Sam);
    const madeUp = new mongoose.Types.ObjectId().toString();

    expect(await outcomeOf(requireMembership(madeUp))).toEqual({ notFound: true });
  });

  it("is not found for an id that isn't a valid id at all", async () => {
    signInAs(users.Sam);

    expect(await outcomeOf(requireMembership("not-a-real-id"))).toEqual({
      notFound: true,
    });
  });

  it("sends a signed-out visitor to sign in", async () => {
    signOut();

    const outcome = await outcomeOf(requireMembership(groupIds["Climbing club"]));

    expect(outcome).toEqual({ redirect: "/signin" });
  });
});
