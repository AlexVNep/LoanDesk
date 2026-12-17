import Link from "next/link";
import { Suspense } from "react";
import { safeReturnTo } from "@/lib/returnTo";
import { SignUpForm } from "./SignUpForm";

export default function SignUpPage({ searchParams }: PageProps<"/signup">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 py-12">
      <h1 className="text-2xl font-bold">Create an account</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <SignUp searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

// Reads the query string, so it's rendered when a request comes in, as on
// the sign-in page.
async function SignUp({
  searchParams,
}: {
  searchParams: PageProps<"/signup">["searchParams"];
}) {
  const returnTo = safeReturnTo((await searchParams).returnTo);

  return (
    <>
      <SignUpForm returnTo={returnTo} />
      <p>
        Already have an account?{" "}
        <Link
          href={{ pathname: "/signin", query: { returnTo } }}
          className="text-blue-600 underline"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}
