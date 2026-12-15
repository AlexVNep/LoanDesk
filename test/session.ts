import { getServerSession } from "next-auth";
import type { SessionUser } from "@/lib/auth";

// Outside a real request, NextAuth's getServerSession() has no cookies to
// read. A test file that needs a session replaces it with a mock by putting
// this at the top of the file:
//
//   jest.mock("next-auth", () => ({
//     __esModule: true,
//     ...jest.requireActual("next-auth"),
//     getServerSession: jest.fn(),
//   }));
//
// and then picks who is signed in with these two functions.

export function signInAs(user: SessionUser) {
  jest.mocked(getServerSession).mockResolvedValue({
    user,
    expires: "2099-01-01T00:00:00.000Z",
  });
}

export function signOut() {
  jest.mocked(getServerSession).mockResolvedValue(null);
}
