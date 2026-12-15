import bcrypt from "bcryptjs";
import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import dbConnect from "@/lib/mongodb";
import { User } from "@/models/User";

export type SessionUser = { id: string; name: string; email: string };

// Returns the user's id, name and email when the email and password match,
// and null otherwise. A wrong password and an unknown email both give null,
// so the sign-in form can't tell anyone which emails have accounts.
export async function verifyCredentials(
  email: string,
  password: string,
): Promise<SessionUser | null> {
  if (!email || !password) return null;

  await dbConnect();
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select(
    "+passwordHash",
  );
  if (!user) return null;

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) return null;

  return { id: user._id.toString(), name: user.name, email: user.email };
}

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  pages: { signIn: "/signin" },
  providers: [
    CredentialsProvider({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      authorize: (credentials) =>
        verifyCredentials(
          credentials?.email ?? "",
          credentials?.password ?? "",
        ),
    }),
  ],
  callbacks: {
    // Build the session from the token, keeping only what the app needs.
    session: ({ session, token }) => ({
      ...session,
      user: {
        id: token.sub ?? "",
        name: token.name ?? "",
        email: token.email ?? "",
      },
    }),
  },
};
