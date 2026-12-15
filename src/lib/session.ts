import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, type SessionUser } from "@/lib/auth";

// Who is making this request, read from the signed session cookie. Server
// code always gets the user from here, never from anything the browser
// sends. With no valid session it sends the visitor to sign in.
export async function getCurrentUser(): Promise<SessionUser> {
  const session = await getServerSession(authOptions);
  if (!session?.user.id) {
    redirect("/signin");
  }
  return session.user;
}
