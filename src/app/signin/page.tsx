import Link from "next/link";
import { Suspense } from "react";
import { safeReturnTo } from "@/lib/returnTo";
import { SignInForm } from "./SignInForm";

export default function SignInPage({ searchParams }: PageProps<"/signin">) {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen">
      <h1 className="text-2xl font-bold mb-4">Sign In</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <SignIn searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

// The query string is only known when a request comes in, so this part is
// rendered then, inside <Suspense>.
async function SignIn({
  searchParams,
}: {
  searchParams: PageProps<"/signin">["searchParams"];
}) {
  const returnTo = safeReturnTo((await searchParams).returnTo);

  return (
    <>
      <SignInForm returnTo={returnTo} />
      <p className="mt-4 text-sm">
        Don&apos;t have an account?{" "}
        <Link
          href={{ pathname: "/signup", query: { returnTo } }}
          className="text-blue-600"
        >
          Sign Up
        </Link>
      </p>
    </>
  );
}
