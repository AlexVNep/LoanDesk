import type { NextAuthOptions } from "next-auth";
import dbConnect from "@/lib/mongodb";
import { User } from "@/models/User";
import { signUp } from "@/app/signup/actions";
import { authOptions, verifyCredentials } from "@/lib/auth";

// verifyCredentials(email, password) is what the NextAuth credentials
// provider calls on sign-in. It returns { id, name, email } for the right
// password and null otherwise, so a wrong password and an unknown email look
// exactly the same to the sign-in form.

type Callbacks = NonNullable<NextAuthOptions["callbacks"]>;
type JwtParams = Parameters<NonNullable<Callbacks["jwt"]>>[0];
type SessionParams = Parameters<NonNullable<Callbacks["session"]>>[0];

const sam = { name: "Sam Lee", email: "sam@example.com", password: "correct-horse" };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    data.set(name, value);
  }
  return data;
}

beforeAll(async () => {
  await dbConnect();
  await User.init();
  const result = await signUp(null, form(sam));
  if (!result?.ok) {
    throw new Error("Couldn't create the test user through signUp.");
  }
});

describe("verifyCredentials", () => {
  it("returns the user's id, name and email for the right password", async () => {
    const stored = await User.findOne({ email: sam.email }).lean();

    const user = await verifyCredentials(sam.email, sam.password);

    expect(user).toEqual({ id: String(stored?._id), name: sam.name, email: sam.email });
  });

  it("finds the user whatever the email's case and the spaces around it", async () => {
    const user = await verifyCredentials("  SAM@Example.com ", sam.password);

    expect(user?.email).toBe(sam.email);
  });

  it("returns null for a wrong password", async () => {
    expect(await verifyCredentials(sam.email, "wrong-password")).toBeNull();
  });

  it("returns null for an unknown email", async () => {
    expect(await verifyCredentials("nobody@example.com", sam.password)).toBeNull();
  });

  it("returns null for an empty password", async () => {
    expect(await verifyCredentials(sam.email, "")).toBeNull();
  });
});

describe("authOptions", () => {
  it("uses the app's own sign-in page", () => {
    expect(authOptions.pages?.signIn).toBe("/signin");
  });

  it("puts only the user's id, name and email in the session", async () => {
    const user = await verifyCredentials(sam.email, sam.password);
    if (!user) {
      throw new Error("The test user couldn't sign in.");
    }

    // This repeats what NextAuth does on sign-in: build a token from the user,
    // run the jwt callback, then build the session from the token. A callback
    // the app doesn't define falls back to NextAuth's default.
    const jwt = authOptions.callbacks?.jwt ?? (({ token }: JwtParams) => token);
    const session =
      authOptions.callbacks?.session ?? (({ session }: SessionParams) => session);

    const token = await jwt({
      token: { name: user.name, email: user.email, sub: user.id },
      user,
      account: null,
    } as JwtParams);
    const result = await session({
      session: {
        user: { name: token.name, email: token.email },
        expires: "2099-01-01T00:00:00.000Z",
      },
      token,
    } as SessionParams);

    expect(result.user).toEqual({ id: user.id, name: user.name, email: user.email });
  });
});
