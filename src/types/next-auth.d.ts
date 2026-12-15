import "next-auth";

// Tells TypeScript what our session's user looks like (see the session
// callback in src/lib/auth.ts), so session.user.id is a string.
declare module "next-auth" {
  interface Session {
    user: { id: string; name: string; email: string };
  }
}
