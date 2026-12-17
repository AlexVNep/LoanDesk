"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import Field from "@/components/Field";

type FormState = { error: string | null; email: string };

const initialState: FormState = { error: null, email: "" };

// returnTo is where to go once signed in. The page has already checked that
// it's a path inside the app.
export function SignInForm({ returnTo }: { returnTo: string }) {
  const router = useRouter();

  async function submit(
    _previous: FormState,
    formData: FormData,
  ): Promise<FormState> {
    const email = String(formData.get("email") ?? "");
    const result = await signIn("credentials", {
      email,
      password: formData.get("password"),
      redirect: false,
    });

    if (result?.ok) {
      router.push(returnTo);
      return initialState;
    }

    // The same message for a wrong password and an unknown email
    return { error: "Invalid email or password", email };
  }

  const [state, formAction, pending] = useActionState(submit, initialState);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      {state.error && (
        <p className="rounded bg-red-50 p-3 text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      <Field
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={state.email}
      />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {pending ? "Signing In..." : "Sign In"}
      </button>
    </form>
  );
}
