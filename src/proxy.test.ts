import { NextRequest, type NextResponse } from "next/server";
import {
  getRedirectUrl,
  unstable_doesMiddlewareMatch,
} from "next/experimental/testing/server";
import { encode } from "next-auth/jwt";
import { config, proxy } from "@/proxy";

// The proxy runs before every page. A signed-out visitor is sent to /signin,
// except on the pages and files they need in order to sign in or sign up. A
// session only counts if its cookie was made with NEXTAUTH_SECRET (set for
// tests in test/setupEnv.ts).

const ORIGIN = "http://localhost:3000";

async function sessionCookie(secret = process.env.NEXTAUTH_SECRET ?? ""): Promise<string> {
  const token = await encode({
    token: { sub: "65a1f0c2e4b0a1b2c3d4e5f6", name: "Sam Lee", email: "sam@example.com" },
    secret,
  });
  return `next-auth.session-token=${token}`;
}

// Where a request for `path` is redirected to, or null if it's let through.
// Paths that the proxy's matcher leaves out never reach the proxy at all.
async function redirectFor(path: string, cookie?: string): Promise<string | null> {
  if (!unstable_doesMiddlewareMatch({ config, url: path })) {
    return null;
  }
  const request = new NextRequest(new URL(path, ORIGIN), {
    headers: cookie ? { cookie } : {},
  });
  const response = await proxy(request);
  return response ? getRedirectUrl(response as NextResponse) : null;
}

describe("proxy", () => {
  it.each(["/", "/groups", "/groups/some-group/equipment"])(
    "sends a signed-out visitor from %s to /signin",
    async (path) => {
      const redirect = await redirectFor(path);

      expect(redirect).not.toBeNull();
      const target = new URL(String(redirect));
      expect(target.origin).toBe(ORIGIN);
      expect(target.pathname).toBe("/signin");
    },
  );

  it.each(["/invites/Zm9vYmFyYmF6", "/groups?page=2"])(
    "sends a signed-out visitor from %s to sign in, then back there",
    async (path) => {
      const target = new URL(String(await redirectFor(path)));

      expect(target.pathname).toBe("/signin");
      expect(target.searchParams.get("returnTo")).toBe(path);
    },
  );

  it.each(["/signin", "/signup"])("lets a signed-out visitor open %s", async (path) => {
    expect(await redirectFor(path)).toBeNull();
  });

  it.each([
    "/api/auth/csrf",
    "/api/auth/callback/credentials",
    "/_next/static/chunks/main.js",
    "/favicon.ico",
  ])("doesn't block %s, which signing in needs", async (path) => {
    expect(await redirectFor(path)).toBeNull();
  });

  it("lets a signed-in user through", async () => {
    expect(await redirectFor("/groups", await sessionCookie())).toBeNull();
  });

  it("treats a session cookie made with another secret as signed out", async () => {
    const forged = await sessionCookie("a-different-secret-that-is-also-32-characters");

    expect(await redirectFor("/groups", forged)).not.toBeNull();
  });

  it("treats a malformed session cookie as signed out", async () => {
    const cookie = "next-auth.session-token=not-a-real-token";

    expect(await redirectFor("/groups", cookie)).not.toBeNull();
  });
});
