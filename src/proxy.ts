import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

export async function proxy(request: NextRequest) {
  // Reads the session cookie and checks its signature with NEXTAUTH_SECRET.
  // A missing, forged, malformed or expired token gives null
  const token = await getToken({ req: request });
  if (!token) {
    // Send them to sign in, then back to the page they asked for.
    const signIn = new URL("/signin", request.url);
    signIn.searchParams.set(
      "returnTo",
      request.nextUrl.pathname + request.nextUrl.search,
    );
    return NextResponse.redirect(signIn);
  }

  return NextResponse.next();
}

export const config = {
  // Every path except NextAuth's routes, Next.js's own files, the favicon,
  // and the sign-in and sign-up pages.
  matcher: [
    "/((?!api/auth/|_next/static/|_next/image|favicon\\.ico$|signin$|signup$).*)",
  ],
};
