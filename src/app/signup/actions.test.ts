import dbConnect from "@/lib/mongodb";
import { User } from "@/models/User";
import { signUp } from "@/app/signup/actions";

// signUp(previousState, formData) is the sign-up form's server action, used
// with React's useActionState. It returns { ok: true } when the account is
// created, or { ok: false, fieldErrors } with one message for each field that
// needs fixing. Signing the new user in happens afterwards in the browser,
// with NextAuth's signIn().

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value);
  }
  return data;
}

const valid = { name: "Sam Lee", password: "correct-horse" };

beforeAll(async () => {
  await dbConnect();
  // The unique index on email must exist before the duplicate tests run.
  await User.init();
});

describe("signUp", () => {
  it("creates exactly one user and returns only { ok: true }", async () => {
    const result = await signUp(null, form({ ...valid, email: "new@example.com" }));

    expect(result).toEqual({ ok: true });
    expect(await User.countDocuments({ email: "new@example.com" })).toBe(1);
  });

  it("stores a bcrypt or argon2 hash, never the password itself", async () => {
    await signUp(null, form({ ...valid, email: "hashed@example.com" }));

    const user = await User.findOne({ email: "hashed@example.com" })
      .select("+passwordHash")
      .lean();

    expect(user?.passwordHash).toMatch(/^\$(2[aby]\$\d{2}\$|argon2(id|i|d)\$)/);
    expect(user?.passwordHash).not.toContain(valid.password);
  });

  it("trims and lowercases the email before storing it", async () => {
    await signUp(null, form({ ...valid, email: "  Mixed.Case@Example.COM " }));

    expect(await User.countDocuments({ email: "mixed.case@example.com" })).toBe(1);
  });

  it("trims the name before storing it", async () => {
    await signUp(null, form({ ...valid, name: "  Sam Lee  ", email: "trimmed@example.com" }));

    const user = await User.findOne({ email: "trimmed@example.com" }).lean();

    expect(user?.name).toBe("Sam Lee");
  });

  it("rejects an email that's already registered, whatever its case", async () => {
    await signUp(null, form({ ...valid, email: "taken@example.com" }));

    const result = await signUp(null, form({ ...valid, email: "TAKEN@Example.com" }));

    expect(result).toEqual({ ok: false, fieldErrors: { email: expect.any(String) } });
    expect(await User.countDocuments({ email: "taken@example.com" })).toBe(1);
  });

  it("creates one user when two sign-ups with the same email arrive at once", async () => {
    const results = await Promise.all([
      signUp(null, form({ ...valid, email: "race@example.com" })),
      signUp(null, form({ ...valid, email: "race@example.com" })),
    ]);

    expect(results).toContainEqual({ ok: true });
    expect(results).toContainEqual({
      ok: false,
      fieldErrors: { email: expect.any(String) },
    });
    expect(await User.countDocuments({ email: "race@example.com" })).toBe(1);
  });

  it.each([
    ["name", "empty", { name: "" }],
    ["name", "only spaces", { name: "   " }],
    ["name", "longer than 80 characters", { name: "a".repeat(81) }],
    ["email", "empty", { email: "" }],
    ["email", "not an email address", { email: "not-an-email" }],
    ["password", "empty", { password: "" }],
    ["password", "shorter than 8 characters", { password: "1234567" }],
  ] as const)(
    "rejects the %s when it's %s, and creates no user",
    async (field, _case, override) => {
      const usersBefore = await User.countDocuments();

      const result = await signUp(
        null,
        form({ ...valid, email: `invalid-${field}@example.com`, ...override }),
      );

      expect(result).toEqual({
        ok: false,
        fieldErrors: { [field]: expect.any(String) },
      });
      expect(await User.countDocuments()).toBe(usersBefore);
    },
  );

  it("reports every missing field at once", async () => {
    const result = await signUp(null, form({}));

    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        name: expect.any(String),
        email: expect.any(String),
        password: expect.any(String),
      },
    });
  });

  it("accepts a name of exactly 80 characters, not counting spaces around it", async () => {
    const result = await signUp(
      null,
      form({ ...valid, name: ` ${"a".repeat(80)} `, email: "long-name@example.com" }),
    );

    expect(result).toEqual({ ok: true });
  });

  it("accepts a password of exactly 8 characters", async () => {
    const result = await signUp(
      null,
      form({ ...valid, password: "12345678", email: "short-password@example.com" }),
    );

    expect(result).toEqual({ ok: true });
  });
});
