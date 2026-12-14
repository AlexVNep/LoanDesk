import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";
import { User } from "@/models/User";

// The User model is the last line of defence: whatever the actions do, the
// database must store emails in one form, refuse duplicates and keep the
// password hash out of ordinary queries.

// Each test uses its own email, so the tests don't depend on each other.
function sam(email: string) {
  return { name: "Sam Lee", email, passwordHash: "not-a-real-hash" };
}

beforeAll(async () => {
  await dbConnect();
  // Builds the indexes, including the unique one on email, before any test
  // relies on them.
  await User.init();
});

describe("User model", () => {
  it("stores the email trimmed and lowercased", async () => {
    const user = await User.create(sam("  Mixed.Case@Example.COM "));

    const stored = await User.findById(user._id).lean();

    expect(stored?.email).toBe("mixed.case@example.com");
  });

  it("rejects a second user with the same email, whatever its case", async () => {
    await User.create(sam("taken@example.com"));

    await expect(User.create(sam("TAKEN@Example.com"))).rejects.toMatchObject({
      code: 11000,
    });
    expect(await User.countDocuments({ email: "taken@example.com" })).toBe(1);
  });

  it.each(["name", "email", "passwordHash"] as const)(
    "requires %s",
    async (field) => {
      const data: Partial<ReturnType<typeof sam>> = sam(
        `missing-${field}@example.com`,
      );
      delete data[field];

      await expect(User.create(data)).rejects.toBeInstanceOf(
        mongoose.Error.ValidationError,
      );
    },
  );

  it("leaves the password hash out of query results unless it's asked for", async () => {
    await User.create(sam("hidden-hash@example.com"));

    const plain = await User.findOne({ email: "hidden-hash@example.com" }).lean();
    const withHash = await User.findOne({ email: "hidden-hash@example.com" })
      .select("+passwordHash")
      .lean();

    expect(plain).not.toBeNull();
    expect(plain).not.toHaveProperty("passwordHash");
    expect(withHash?.passwordHash).toBe("not-a-real-hash");
  });

  it("records when the user was created and last updated", async () => {
    const user = await User.create(sam("timestamps@example.com"));

    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toBeInstanceOf(Date);
  });
});
