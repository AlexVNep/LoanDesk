"use client";

import { signOut } from "next-auth/react";

export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: "/signin" })}
      className="self-start rounded border border-zinc-400 px-4 py-2"
    >
      Sign out
    </button>
  );
}
