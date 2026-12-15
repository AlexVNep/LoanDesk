import Link from "next/link";
import { SignUpForm } from "./SignUpForm";

export default function SignUpPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 py-12">
      <h1 className="text-2xl font-bold">Create an account</h1>
      <SignUpForm />
      <p>
        Already have an account?{" "}
        <Link href="/signin" className="text-blue-600 underline">
          Sign in
        </Link>
      </p>
    </main>
  );
}
