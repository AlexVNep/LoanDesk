# LD-02 guide: sign up, sign in, sign out

This guide takes you through [LD-02](../tickets/LD-02-auth.md) one step at a time. By the end, people can create an account, sign in and sign out, and every page except sign-in and sign-up needs a session.

## How to use this guide

- Do the steps in order. Each one builds on the one before.
- Type the code rather than pasting it. It's slower, but you notice the details, and the details are what the review looks at.
- Read the **Why** under each piece of code before you move on. In your PR you should be able to explain every line in your own words.
- Each step ends with a **Check**. Don't start the next step until it passes. If it doesn't, compare your files with the guide line by line, then look at [When something goes wrong](#when-something-goes-wrong). If you're still stuck, send me the command you ran and its full output.
- Each step ends with a **Commit**, so your history shows the work in small pieces.

The tests are already written. You make them pass, one step at a time.

## How the pieces fit together

1. On `/signup`, the form sends the name, email and password to a **server action**, `signUp`. It checks them, hashes the password and saves a **User**.
2. The browser then signs in with NextAuth's `signIn()`. That sends the email and password to NextAuth's **routes** under `/api/auth/`, which call our **`verifyCredentials`**.
3. If they match, NextAuth gives the browser a **session cookie**, signed so that nobody can change it or make their own.
4. On every request, the **proxy** checks that cookie before the page runs. No valid cookie means a redirect to `/signin`.
5. Pages and server actions find out who the user is with **`getCurrentUser()`**, which reads the session. Never from anything the browser sends.

## What you'll build

| Step | Files | What they do |
|---|---|---|
| 1 | `package.json` | Adds NextAuth and bcrypt |
| 2 | `src/lib/env.ts`, `.env.example`, `README.md` | Check the two NextAuth settings when the server starts |
| 3 | `src/models/User.ts` | The User model |
| 4 | `src/app/signup/actions.ts` | `signUp`, the sign-up server action |
| 5 | `src/lib/auth.ts`, `src/types/next-auth.d.ts` | `verifyCredentials` and the NextAuth settings |
| 6 | `src/app/api/auth/[...nextauth]/route.ts` | NextAuth's routes |
| 7 | `src/proxy.ts` | Sends signed-out visitors to sign-in |
| 8 | `src/components/Field.tsx`, `src/app/signin/` | The sign-in page |
| 9 | `src/lib/session.ts`, `src/components/SignOutButton.tsx`, `src/app/groups/page.tsx`, `next.config.ts` | `getCurrentUser()`, the groups placeholder and signing out |
| 10 | `src/app/signup/` | The sign-up page |
| 11 | | Final checks and the pull request |

## Step 0: Get ready

Make sure you're on the ticket's branch:

```bash
git switch LD-02-auth
git status
```

Besides the new tests, `git status` shows three files of your own:

- **`src/app/layout.tsx`.** You added `m-2 scrollable-none`. `scrollable-none` isn't a Tailwind class, so it does nothing, and styling isn't part of this ticket. Undo it with `git restore src/app/layout.tsx`. If you want the margin, add it later in a small PR of its own.
- **`src/app/page.tsx`.** Step 9 deletes this file, so leave it for now.
- **`src/app/signup/page.tsx`.** Step 10 replaces it, so leave it too.

Commit the tests first, so your history shows them before the code. Then commit this guide and the other docs:

```bash
git add jest.config.ts test/setupEnv.ts src/lib/env.test.ts src/models/User.test.ts \
  src/app/signup/actions.test.ts src/lib/auth.test.ts src/proxy.test.ts
git commit -m "test(auth): add failing tests for users, sign-up, sign-in and the proxy (LD-02)"

git add docs
git commit -m "docs: add the LD-02 guide and make the project guided (LD-02)"
```

**Check.** Run the tests:

```bash
pnpm test
```

They fail, and that's expected: you haven't written anything they test yet. You should see `Test Suites: 5 failed, 2 passed` and `Tests: 21 failed, 12 passed`. Most failures say `Cannot find module`, for a file you haven't created or a package you haven't installed.

## Step 1: Install the packages

```bash
pnpm add next-auth bcryptjs
```

- **next-auth** (version 4) handles signing in, the session cookie and signing out. Version 4.24 supports Next.js 16.
- **bcryptjs** hashes passwords with bcrypt. It's plain JavaScript, so it installs without compiling anything. The `bcrypt` package is faster, but it has a native build step that pnpm makes you approve.

**Check.** `package.json` lists `next-auth` (4.24 or later) and `bcryptjs` (3 or later) under `dependencies`.

**Commit.**

```bash
git add package.json pnpm-lock.yaml
git commit -m "chore(auth): add next-auth and bcryptjs (LD-02)"
```

## Step 2: Two new environment variables

NextAuth needs two settings:

- **`NEXTAUTH_SECRET`** signs the session cookie. Anyone who knows it can make a cookie that says they're any user they like, so it must be long, random and never committed.
- **`NEXTAUTH_URL`** is the app's address. NextAuth uses it to build its own links.

**2a.** In `src/lib/env.ts`, add the two variables to `envSchema`, below `MONGODB_URI`. The whole schema then looks like this:

```ts
const envSchema = z.object({
  MONGODB_URI: z
    .string({ error: "is required" })
    .min(1, "is required")
    .regex(
      /^mongodb(\+srv)?:\/\//,
      "must start with mongodb:// or mongodb+srv://",
    ),
  NEXTAUTH_SECRET: z
    .string({ error: "is required" })
    .min(32, "must be at least 32 characters"),
  NEXTAUTH_URL: z
    .string({ error: "is required" })
    .regex(/^https?:\/\/\S+$/, "must start with http:// or https://"),
});
```

**Why**

- 32 characters is the shortest secret the tests accept. A short secret is easier to guess.
- The rest of `env.ts` needs no change. It already reports every bad variable by name, and never prints the values.

**2b.** Replace the contents of `.env.example` with:

```bash title=".env.example"
MONGODB_URI=mongodb://localhost:27017/loanDesk
# Signs the session cookies. At least 32 characters: make one with
#   openssl rand -base64 32
NEXTAUTH_SECRET=
NEXTAUTH_URL=http://localhost:3000
```

**2c.** Add the same two variables to your own `.env.local`, with real values. Make a secret with:

```bash
openssl rand -base64 32
```

Paste the output after `NEXTAUTH_SECRET=`. Git ignores `.env.local`, so the secret never gets committed.

**2d.** In `README.md`, add two rows to the table under **Environment variables**:

```markdown
| `NEXTAUTH_SECRET` | Yes | Signs the session cookies. At least 32 random characters: `openssl rand -base64 32` |
| `NEXTAUTH_URL` | Yes | The app's address, such as `http://localhost:3000` |
```

**Check.**

```bash
pnpm test src/lib/env.test.ts
```

All 19 tests pass.

**Commit.**

```bash
git add src/lib/env.ts .env.example README.md
git commit -m "feat(auth): check NEXTAUTH_SECRET and NEXTAUTH_URL at startup (LD-02)"
```

## Step 3: The User model

Create `src/models/User.ts`:

```ts title="src/models/User.ts"
import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
    },
    passwordHash: { type: String, required: true, select: false },
  },
  { timestamps: true },
);

export type UserFields = InferSchemaType<typeof userSchema>;

// Next.js reloads this file in development whenever you save a change.
// Defining the same model twice throws, so reuse it if it already exists.
export const User: Model<UserFields> =
  (mongoose.models.User as Model<UserFields> | undefined) ??
  mongoose.model<UserFields>("User", userSchema);
```

**Why**

- **`trim` and `lowercase` on `email`.** Mongoose tidies the email before saving it, so `Sam@Example.com` and `sam@example.com` end up as the same account.
- **`unique: true`.** MongoDB builds a *unique index* on `email`, and that's what really stops duplicate accounts. Checking "is this email taken?" in your code first isn't enough. Two sign-ups that arrive at the same moment can both check, both find nothing, and both save. The database checks the index as it writes each document, so the second write always fails. The test "creates one user when two sign-ups with the same email arrive at once" checks exactly this.
- **`select: false` on `passwordHash`.** Queries leave the hash out unless you ask for it with `.select("+passwordHash")`. Code that loads a user only to show their name can't leak the hash by accident.
- **`timestamps: true`** adds `createdAt` and `updatedAt`.
- **The last lines.** In development, Next.js reloads a file every time you save it, and Mongoose throws an `OverwriteModelError` if a model is defined twice. Reusing `mongoose.models.User` avoids that. `UserFields` is the TypeScript type that Mongoose works out from the schema.

**Check.**

```bash
pnpm test src/models
```

All 7 tests pass.

**Commit.**

```bash
git add src/models/User.ts
git commit -m "feat(auth): add the User model (LD-02)"
```

## Step 4: The sign-up server action

Create `src/app/signup/actions.ts`:

```ts title="src/app/signup/actions.ts"
"use server";

import bcrypt from "bcryptjs";
import { z } from "zod";
import dbConnect from "@/lib/mongodb";
import { User } from "@/models/User";

type Field = "name" | "email" | "password";

export type SignUpState =
  | { ok: true }
  | { ok: false; fieldErrors: Partial<Record<Field, string>> }
  | null;

const signUpSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name.")
    .max(80, "Use 80 characters or fewer."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email address.")),
  password: z.string().min(8, "Use at least 8 characters."),
});

export async function signUp(
  _previous: SignUpState,
  formData: FormData,
): Promise<SignUpState> {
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

  // 2. Hash the password. Only the hash is ever stored.
  const passwordHash = await bcrypt.hash(password, 10);

  // 3. Create the user. The unique index on email rejects a duplicate.
  await dbConnect();
  try {
    await User.create({ name, email, passwordHash });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return {
        ok: false,
        fieldErrors: { email: "An account with this email already exists." },
      };
    }
    throw error;
  }

  // 4. Report success, and nothing else.
  return { ok: true };
}

// MongoDB's error code for "this would break a unique index".
function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}
```

**Why**

- **`"use server"`** at the top makes every exported function in the file a *server action*: the browser can call it, but it runs on the server. Anyone can call it with any data, not only through your form, so it checks everything itself.
- **`SignUpState`** is what the form gets back:
  - `null` before the first submit
  - `{ ok: true }` when the account was created
  - `{ ok: false, fieldErrors }` with one message for each field that needs fixing
- **`_previous`** is the state from the last submit, which React's `useActionState` passes in. We don't need it, and the leading `_` says so.
- **The Zod schema** holds the ticket's rules: a name of 1–80 characters after trimming, a valid email and a password of at least 8 characters.
  - `.trim().toLowerCase()` tidies the email before anything else uses it.
  - `.pipe(z.email(...))` checks the format *after* tidying, so `" Sam@Example.com "` is accepted.
- **`formData.get("name") ?? ""`.** `get` returns `null` for a missing field. Turning that into `""` gives the user "Enter your name." instead of a confusing type error. Don't use `String(...)` here: a file sent in that field would become the text `"[object File]"` and pass.
- **The loop** keeps the first message for each field, so a field never shows two errors at once.
- **`bcrypt.hash(password, 10)`.** bcrypt is slow on purpose, so guessing passwords from a stolen hash takes a very long time. 10 is the cost: each step up doubles the time.
- **There's no "is this email taken?" query** before `create`. The unique index from step 3 does that check. If the email exists, MongoDB rejects the write with error code `11000`, and we turn that into a normal field error. Without the `try`/`catch`, a duplicate sign-up would crash with a 500 error. Any other error is thrown again (`throw error`), because hiding it would hide real problems.
- **It returns `{ ok: true }` and nothing else.** Never return the user document from a server action: whatever an action returns is sent to the browser, and the document holds the hash.

**Check.**

```bash
pnpm test src/app/signup
```

All 16 tests pass.

**Commit.**

```bash
git add src/app/signup/actions.ts
git commit -m "feat(auth): add the sign-up server action (LD-02)"
```

## Step 5: The NextAuth settings and checking passwords

Create `src/lib/auth.ts`:

```ts title="src/lib/auth.ts"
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
  if (!email || !password) {
    return null;
  }

  await dbConnect();
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select(
    "+passwordHash",
  );
  if (!user) {
    return null;
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    return null;
  }

  return { id: String(user._id), name: user.name, email: user.email };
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
        verifyCredentials(credentials?.email ?? "", credentials?.password ?? ""),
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
```

**Why: `verifyCredentials`**

- **It returns `null` for every failure:** an empty field, an unknown email or a wrong password. The sign-in form can then show one message for all of them, so it doesn't tell anyone which emails have accounts.
- **`.select("+passwordHash")`** asks for the hash that the model hides by default. This is the only place in the app that needs it.
- **`bcrypt.compare`** hashes the typed password the same way and compares the two hashes. A hash can't be turned back into the password; you can only check a guess against it.
- **It returns only `id`, `name` and `email`,** never the whole document.

**Why: `authOptions`**

- **`session: { strategy: "jwt" }`** keeps the session in a signed cookie instead of the database. NextAuth's credentials provider only works this way.
- **`pages: { signIn: "/signin" }`** points NextAuth at our sign-in page instead of its built-in one.
- **`authorize`** is what NextAuth calls when someone signs in. It hands over to `verifyCredentials`.
- **The `session` callback** builds the session the app sees. It lists exactly the three fields we want, so nothing else can slip in later. `token.sub` is the user's id: NextAuth stores the `id` returned by `authorize` there.

Then create `src/types/next-auth.d.ts`:

```ts title="src/types/next-auth.d.ts"
import "next-auth";

// Tells TypeScript what our session's user looks like (see the session
// callback in src/lib/auth.ts), so session.user.id is a string.
declare module "next-auth" {
  interface Session {
    user: { id: string; name: string; email: string };
  }
}
```

**Why.** NextAuth's own `Session` type has no `id`, and every field in it is optional. This file adds to NextAuth's types (it's called *module augmentation*), so that TypeScript knows what our session callback really returns. Then `session.user.id` is a `string` everywhere.

**Check.**

```bash
pnpm test src/lib/auth.test.ts
```

All 7 tests pass. Don't run `pnpm typecheck` yet: it checks the test files too, and `src/proxy.test.ts` imports a file you'll only create in step 7.

**Commit.**

```bash
git add src/lib/auth.ts src/types/next-auth.d.ts
git commit -m "feat(auth): check credentials and configure NextAuth (LD-02)"
```

## Step 6: NextAuth's routes

Create `src/app/api/auth/[...nextauth]/route.ts`. The folder name really is `[...nextauth]`, with the brackets and the dots. In a terminal, put quotes around it: `mkdir -p "src/app/api/auth/[...nextauth]"`.

```ts title="src/app/api/auth/[...nextauth]/route.ts"
import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
```

**Why.** `[...nextauth]` is a *catch-all* route: it matches `/api/auth/` followed by anything. That covers `/api/auth/csrf`, `/api/auth/session` and `/api/auth/callback/credentials`, among others. NextAuth answers all of them with one handler, for both GET and POST requests. `signIn()` and `signOut()` in the browser talk to these routes.

**Check.** Start the app:

```bash
pnpm dev
```

Open <http://localhost:3000/api/auth/providers>. You should see some JSON with a `credentials` entry.

If you get a 404 page instead, check the folder names. Next.js builds the URL from them, so the path must be exactly `src/app/api/auth/[...nextauth]/route.ts`. A misspelled folder, such as `apt` for `api`, gives a 404 without any other error.

If the server stops as it starts with `Invalid environment variables`, go back to step 2c. Stop the server with Ctrl+C.

**Commit.**

```bash
git add "src/app/api/auth/[...nextauth]/route.ts"
git commit -m "feat(auth): add the NextAuth route handler (LD-02)"
```

## Step 7: The proxy

Create `src/proxy.ts`:

```ts title="src/proxy.ts"
import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

export async function proxy(request: NextRequest) {
  // Reads the session cookie and checks its signature with NEXTAUTH_SECRET.
  // A missing, forged, malformed or expired cookie gives null.
  const token = await getToken({ req: request });

  if (!token) {
    return NextResponse.redirect(new URL("/signin", request.url));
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
```

**Why**

- **Next.js 16 runs `src/proxy.ts`** before every request whose path matches `config.matcher`. Older tutorials call this file `middleware.ts`; Next.js 16 renamed it, and the old name is deprecated.
- **`getToken` checks more than whether a cookie exists.** It verifies the cookie's signature with `NEXTAUTH_SECRET` and checks that it hasn't expired. A cookie someone made up, or made with another secret, gives `null`. Two of the tests check this.
- **The matcher fails closed.** It lists the few paths that must work without signing in, and everything else needs a session, so any page you add later is protected automatically. The opposite, listing the pages to protect, fails open: forget one and it's public.
- **The public paths are:**
  - NextAuth's routes (`api/auth/`)
  - Next.js's own files (`_next/static/` and `_next/image`)
  - the favicon
  - the sign-in and sign-up pages

  The `$` means "the path ends here". `/signin` is public, but a page you might add later at `/signin-history` wouldn't be.
- **The sign-in page has to be on that list.** Otherwise a signed-out visitor would be sent to `/signin`, which would send them to `/signin` again, forever.

**Check.**

```bash
pnpm test
pnpm typecheck
```

Every test file passes now (`Tests: 68 passed, 68 total`), and the type check finds no errors.

**Commit.**

```bash
git add src/proxy.ts
git commit -m "feat(auth): send signed-out visitors to sign-in (LD-02)"
```

## Step 8: The sign-in page

From here on you need your MongoDB server running, the one in your `MONGODB_URI`, because the pages use the database.

The sign-in page is three files. First, a small component that both forms use. Create `src/components/Field.tsx`:

```tsx title="src/components/Field.tsx"
type FieldProps = {
  name: string;
  label: string;
  type?: string;
  autoComplete?: string;
  defaultValue?: string;
  error?: string;
};

// A labelled input with its error message underneath.
export function Field({
  name,
  label,
  type = "text",
  autoComplete,
  defaultValue,
  error,
}: FieldProps) {
  const errorId = `${name}-error`;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        autoComplete={autoComplete}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="rounded border border-zinc-400 px-3 py-2"
      />
      {error && (
        <p id={errorId} className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
```

Then the form. Create `src/app/signin/SignInForm.tsx`:

```tsx title="src/app/signin/SignInForm.tsx"
"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Field } from "@/components/Field";

type FormState = { error: string | null; email: string };

const initialState: FormState = { error: null, email: "" };

export function SignInForm() {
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
      router.push("/groups");
      return initialState;
    }

    // The same message for a wrong password and an unknown email.
    return { error: "Email or password is incorrect.", email };
  }

  const [state, formAction, pending] = useActionState(submit, initialState);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      {state.error && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <Field
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        defaultValue={state.email}
      />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="current-password"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
```

Then the page. Create `src/app/signin/page.tsx`:

```tsx title="src/app/signin/page.tsx"
import Link from "next/link";
import { SignInForm } from "./SignInForm";

export default function SignInPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-col gap-6 py-12">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <SignInForm />
      <p>
        No account yet?{" "}
        <Link href="/signup" className="text-blue-600 underline">
          Create one
        </Link>
      </p>
    </main>
  );
}
```

**Why**

- **The page is a server component,** which is the default. Only the form needs to run in the browser, because it has state and responds to the user, so only the form's file starts with `"use client"`. Keep `"use client"` on the smallest piece that needs it; everything else stays on the server.
- **`useActionState(submit, initialState)`:**
  - runs `submit` when the form is submitted
  - keeps whatever `submit` returns as `state`
  - sets `pending` while `submit` runs. The button is disabled then, so nobody can submit twice.
- **`signIn("credentials", { ..., redirect: false })`** sends the email and password to NextAuth, which calls `verifyCredentials`. With `redirect: false` it returns the result instead of reloading the page, so we can show our own message.
- **On success, `router.push("/groups")`** goes to the groups page, which you'll build in step 9.
- **On failure there's one message,** whatever went wrong. That's the acceptance criterion "A wrong password and an unknown email show the same message".
- **React empties a form after its action finishes.** Returning the email in the state, and passing it to `defaultValue`, puts it back, so a mistyped password doesn't make you retype the email. The password is never kept.
- **`noValidate`** turns off the browser's own checks, such as its popup for a badly formed email, so you always see the server's messages. Checks in the browser are a nice extra (LD-07 adds them), but the server's checks are the ones that count.
- **`Field` connects each label to its input** with `htmlFor` and `id`, so clicking the label focuses the input and screen readers read it out. `aria-describedby` links an error to its input in the same way.

**Check.** Run `pnpm dev` and open <http://localhost:3000/signin>. Enter any email and password and press **Sign in**. You should see "Email or password is incorrect.", because there are no users yet.

The browser console shows a `401 (Unauthorized)` for that request. That's NextAuth turning the password down, and it's expected.

**Commit.**

```bash
git add src/components/Field.tsx src/app/signin
git commit -m "feat(auth): add the sign-in page (LD-02)"
```

## Step 9: `getCurrentUser()`, the groups page and signing out

Create `src/lib/session.ts`:

```ts title="src/lib/session.ts"
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, type SessionUser } from "@/lib/auth";

// Who is making this request, read from the signed session cookie. Server
// code always gets the user from here, never from anything the browser
// sends. With no valid session it sends the visitor to sign in.
export async function getCurrentUser(): Promise<SessionUser> {
  const session = await getServerSession(authOptions);
  if (!session?.user.id) {
    redirect("/signin");
  }
  return session.user;
}
```

Create `src/components/SignOutButton.tsx`:

```tsx title="src/components/SignOutButton.tsx"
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
```

Create `src/app/groups/page.tsx`:

```tsx title="src/app/groups/page.tsx"
import { Suspense } from "react";
import { SignOutButton } from "@/components/SignOutButton";
import { getCurrentUser } from "@/lib/session";

export default function GroupsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 py-12">
      <h1 className="text-2xl font-bold">Your groups</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <SignedInAs />
      </Suspense>
      <p>You&apos;re not in any groups yet.</p>
      <SignOutButton />
    </main>
  );
}

// Reads the session, so it can only run when a request comes in. The
// <Suspense> boundary above lets the rest of the page be built ahead of time.
async function SignedInAs() {
  const user = await getCurrentUser();

  return (
    <p>
      Signed in as {user.name} ({user.email}).
    </p>
  );
}
```

Finally, the home page. There isn't one: `/` sends everyone to their groups.

1. Delete `src/app/page.tsx`.
2. In `next.config.ts`, add a `redirects` function below `partialPrefetching: true`. The config then looks like this:

```ts
const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // There's no home page: everyone starts on their groups page.
  async redirects() {
    return [{ source: "/", destination: "/groups", permanent: false }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};
```

**Why**

- **`getCurrentUser()` is how server code finds out who's asking,** from now on. It reads the user from the signed session cookie, so the browser can't pretend to be somebody else. From LD-03 on, every page and server action that needs the user calls it. Never take a user id from a form field or the URL.
- **Without a valid session it redirects to `/signin`.** The proxy should already have done that, but code that needs the user doesn't rely on it. If something is ever misconfigured, it fails closed instead of carrying on with no user.
- **Why the `<Suspense>` boundary.** This project has *Cache Components* switched on (`cacheComponents: true` in `next.config.ts`), so Next.js builds each page ahead of time wherever it can.
  - Reading the session means reading a cookie, which can only happen when a real request arrives. So that part of the page must sit inside a `<Suspense>` boundary.
  - The heading and text are built ahead of time, and the "Signed in as" line arrives when the request does.
  - Without the boundary, `pnpm build` fails with "Next.js encountered uncached or runtime data during prerendering".
  - The same goes for every page that reads the session.
- **`SignOutButton` is a client component,** because `signOut()` runs in the browser. It asks NextAuth to delete the session cookie, then goes to `/signin`.
- **Why a redirect in `next.config.ts`,** and not a `src/app/page.tsx` that calls `redirect("/groups")`? That would work, but with Cache Components the dev server would log an error every time someone opened `/`. The config redirect runs before the proxy, so a signed-out visitor goes `/` → `/groups` → `/signin`.

**Check.** Restart `pnpm dev`, because changes to `next.config.ts` need a restart. Then open <http://localhost:3000/> and <http://localhost:3000/groups>. Both should end up on `/signin`, because you're not signed in.

You can't sign in yet, because there are no users. That's the next step.

**Commit.** `git add` also records the deleted `page.tsx`:

```bash
git add src/lib/session.ts src/components/SignOutButton.tsx src/app/groups next.config.ts src/app/page.tsx
git commit -m "feat(auth): add the groups placeholder and sign-out (LD-02)"
```

## Step 10: The sign-up page

Create `src/app/signup/SignUpForm.tsx`:

```tsx title="src/app/signup/SignUpForm.tsx"
"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Field } from "@/components/Field";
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
```

Replace the contents of `src/app/signup/page.tsx` with:

```tsx title="src/app/signup/page.tsx"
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
```

**Why**

- **`submit` runs in the browser.** It calls the server action `signUp`. If the account was created, it signs in straight away with the same email and password, so a new user ends up signed in, as the ticket asks. If that sign-in fails for any reason, it sends them to `/signin` rather than to a page they can't open.
- **The errors come from the server action,** so each one appears under the field it belongs to.
- **As on the sign-in form,** the name and email are kept after an error, and the password isn't.
- **`autoComplete="new-password"`** tells password managers this is a new password, so they offer to suggest and save one.

**Check.** Walk through the whole journey with `pnpm dev` running:

1. Open <http://localhost:3000/signup>. Type a name, the email `not-an-email` and the password `123`, and submit. The email and password each show their own error, and the name and email you typed are still there.
2. Sign up properly, with an email in mixed case such as `Sam@Example.com`. You land on `/groups`, which says "Signed in as …" with the email in lowercase.
3. Reload the page. You're still signed in.
4. Press **Sign out**. You land on `/signin`. Open <http://localhost:3000/groups>: you're sent back to `/signin`.
5. Try to sign up again with the same email in different case, such as `SAM@example.com`. The email field says the account already exists.
6. On `/signin`, try your email with a wrong password, then an email that has no account. Both show exactly the same message.
7. Sign in with the right email and password. You land on `/groups`.
8. If you have MongoDB Compass or `mongosh`, look at the `users` collection. The `passwordHash` starts with `$2b$10$`, and your password appears nowhere.

**Commit.**

```bash
git add src/app/signup/SignUpForm.tsx src/app/signup/page.tsx
git commit -m "feat(auth): add the sign-up page (LD-02)"
```

## Step 11: Final checks and the pull request

Run all four checks. They must all pass:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Don't skip `pnpm build`. It's the only one of the four that catches the Cache Components problem from step 9.

Then go through the **Definition of done** in the [epic](../tickets/LD-00-epic.md). In particular:

- No `console.log`, commented-out code or stray TODOs.
- `git status` shows nothing left over.

Push the branch and open the PR against `develop`:

```bash
gh auth status    # the active account must be your personal one, not your work one
git push -u origin LD-02-auth
gh pr create --base develop --title "LD-02: Sign up, sign in, sign out"
```

When `gh` asks for the body, fill in the PR template from the epic. In **AI use**, say three things:

- you followed this guide, which Claude wrote at your supervisor's request
- Claude wrote the tests
- both are logged in `docs/ai-log.md`

Then tell me the PR is ready, and I'll review it.

## When something goes wrong

| What you see | Where to look |
|---|---|
| `Invalid environment variables` when the server starts, naming `NEXTAUTH_SECRET` or `NEXTAUTH_URL` | Step 2c: the variable is missing from `.env.local`, or the secret is shorter than 32 characters |
| `Cannot find module 'next-auth/jwt'` (or `bcryptjs`) in the tests | Step 1: the packages aren't installed |
| ``OverwriteModelError: Cannot overwrite `User` model once compiled`` | Step 3: the last lines of `src/models/User.ts` |
| A second sign-up with the same email crashes with `E11000 duplicate key error` | Step 4: the `try`/`catch` and `isDuplicateKeyError` |
| `Property 'id' does not exist` on `session.user` | Step 5: `src/types/next-auth.d.ts` is missing or misspelled |
| A 404 page at `/api/auth/providers` | Step 6: a folder name in `src/app/api/auth/[...nextauth]/` is misspelled |
| The browser says the page redirected too many times | Step 7: `signin$` is missing from the proxy's matcher |
| The sign-in page loads without its styles | Step 7: `_next/static/` is missing from the matcher |
| `pnpm build` fails with "uncached or runtime data during prerendering" | Step 9: something reads the session outside a `<Suspense>` boundary |
| A `401 (Unauthorized)` in the browser console after a failed sign-in | Nothing's wrong: that's NextAuth turning the password down |

## If you look at other tutorials

Many NextAuth tutorials were written for older versions of Next.js. In this project:

- The file is `src/proxy.ts`, not `middleware.ts`.
- NextAuth's routes live in `src/app/api/auth/[...nextauth]/route.ts`, not `pages/api/auth/[...nextauth].ts`.
- Server code gets the user with `getCurrentUser()`, which calls `getServerSession(authOptions)` with one argument.
- You don't need `SessionProvider` or `useSession`, because nothing here reads the session in the browser.
