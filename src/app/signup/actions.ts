"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import { emailSchema } from "@/lib/email";
import dbConnect, { isDuplicateKeyError } from "@/lib/mongodb";
import { User } from "@/models/User";

type Field = "name" | "email" | "password";

export type SignupState =
  | { ok: true }
  | { ok: false; fieldErrors: Partial<Record<Field, string>> }
  | null;

const signUpSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name")
    .max(80, "Use 80 characters or fewer"),
  email: emailSchema,
  password: z.string().min(8, "Use at least 8 characters"),
});

export async function signUp(
  _previous: SignupState,
  formData: FormData,
): Promise<SignupState> {
  // 1. Check the input on the server, whatever the browser already checked.
  const parsed = signUpSchema.safeParse({
    name: formData.get("name") ?? "",
    email: formData.get("email") ?? "",
    password: formData.get("password") ?? "",
  });

  if (!parsed.success) {
    const fieldErrors: Partial<Record<Field, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as Field;
      fieldErrors[field] ??= issue.message;
    }
    return { ok: false, fieldErrors };
  }

  const { name, email, password } = parsed.data;

  // 2. Hash the password. Only the has is ever stored.
  const passwordHash = await bcrypt.hash(password, 10);

  // 3. Create the user. The unique index on the email will prevent duplicates.
  await dbConnect();
  try {
    await User.create({ name, email, passwordHash });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return {
        ok: false,
        fieldErrors: { email: "Email already in use" },
      };
    }
    throw error;
  }
  // 4. Report success, and nothing else
  return { ok: true };
}
