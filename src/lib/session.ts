import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, type SessionUser } from "@/lib/auth";

// Who is making this request, read from the signed session cookie, or null
// when nobody is signed in. Server code always gets the user from here,
// never from anything the browser sends.
export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getServerSession(authOptions);
  return session?.user.id ? session.user : null;
}

// The same, for pages: with no valid session it sends the visitor to sign in.
export async function getCurrentUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  return user;
}
