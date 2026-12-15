"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import Field from "@/components/Field";
import { signUp, type SignUpState } from "./actions";

type FormState = {
  result: SignUpState;
  // What was typed, so a mistake doesn't empty the form. Never the password.
  name: string;
  email: string;
};

const initialState: FormState = { result: null, name: "", email: "" };

export function SignUpForm() {
  const router = useRouter();

  async function submit(
    previous: FormState,
    formData: FormData,
  ): Promise<FormState> {
    const result = await signUp(previous.result, formData);

    if (result?.ok) {
      // The account exists, so sign in with the same email and password.
      const signedIn = await signIn("credentials", {
        email: formData.get("email"),
        password: formData.get("password"),
        redirect: false,
      });
      router.push(signedIn?.ok ? "/groups" : "/signin");
    }

    return {
      result,
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
    };
  }

  const [state, formAction, pending] = useActionState(submit, initialState);
  const errors = state.result?.ok === false ? state.result.fieldErrors : {};

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <Field
        name="name"
        label="Name"
        autoComplete="name"
        defaultValue={state.name}
        error={errors.name}
      />
      <Field
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        defaultValue={state.email}
        error={errors.email}
      />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        error={errors.password}
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {pending ? "Creating your account…" : "Create account"}
      </button>
    </form>
  );
}
