# LD-05 guide: invites

This guide takes you through [LD-05](../tickets/LD-05-invites.md) one step at a time. By the end, a group's owner can invite someone by email as a member or a viewer, see the invites that are still pending, and revoke one. The person invited opens the link, signs in or signs up, comes back to the invite and accepts it.

Invites are the first feature where someone from outside a group does something to it. The only thing that lets them in is the link. So most of this ticket is about what can go wrong with a link:

- someone guesses one
- someone forwards one
- someone clicks one twice at the same moment
- a link has expired
- a link sends people to another site

Take your time over the **Why** sections.

## How to use this guide

- Do the steps in order. Each one builds on the one before.
- Type the code rather than pasting it. It's slower, but you notice the details, and the details are what the review looks at.
- Read the **Why** under each piece of code before you move on. In your PR you should be able to explain every line in your own words.
- Each step ends with a **Check**. Don't start the next step until it passes. If it doesn't, compare your files with the guide line by line, then look at [When something goes wrong](#when-something-goes-wrong). If you're still stuck, send me the command you ran and its full output.
- Each step ends with a **Commit**, so your history shows the work in small pieces.

The tests are already written. You make them pass, one step at a time.

## How the pieces fit together

1. **An invite** records the group, the email address, the role, who sent it, when it expires and its status: `pending`, `used`, `revoked` or `expired`. Its link ends in a random **token**. The database stores only a hash of the token, never the token itself.
2. **The current time comes from `clock.now()`**, which a test can set. That's how the tests check an invite one second before and one second after the 7-day mark without waiting a week.
3. **Owners create and revoke invites** through `groupAction` with `roles: ["owner"]`, so the LD-04 wrapper checks the session, the membership and the role. The actions check the rest:
   - creating: the person isn't already a member and has no pending invite
   - revoking: the invite belongs to this group and is still pending
4. **Accepting is a `userAction`.** The person accepting isn't a member yet, so the only thing the wrapper can check is that they're signed in. The action finds the invite from the token, then checks:
   1. that it's still pending
   2. that it was sent to their email address

   It then marks the invite used, in one step that only one request can win, and creates the membership. The audit event is filed under the invite's group.
5. **After signing in, you come back to the page you wanted.** The proxy sends a signed-out visitor to `/signin?returnTo=<the page they wanted>`. Sign-in and sign-up go back to that page afterwards, but only if it's a page inside the app.
6. **Two new pages:** the owner's invites page at `/groups/[groupId]/invites`, and the invite page at `/invites/[token]`.

## What you'll build

| Step | Files | What they do |
|---|---|---|
| 1 | `src/lib/clock.ts`, `src/models/Invite.ts` | A clock the tests can set, and the invite model |
| 2 | `src/lib/email.ts`, `src/lib/mongodb.ts`, `src/app/signup/actions.ts` | One email rule for sign-up and invites, and a shared duplicate-key check |
| 3 | `src/lib/invites.ts` | Tokens, whether an invite is still usable, and reading invites |
| 4 | `src/app/invites/actions.ts` | Creating and revoking invites |
| 5 | `src/app/invites/actions.ts` | Accepting an invite |
| 6 | `src/lib/returnTo.ts`, `src/proxy.ts`, the sign-in and sign-up pages and forms | Coming back to the page you wanted after signing in |
| 7 | `src/app/groups/[groupId]/page.tsx`, `src/app/groups/[groupId]/invites/` | The owner's invites page |
| 8 | `src/app/invites/[token]/` | The invite page |
| 9 | | Final checks and the pull request |

## Step 0: Get ready

Your LD-04 PR is merged, and your local `develop` already has it. Start the new branch from an up-to-date `develop`. The new test files and docs are already in your working copy, and `git switch -c` brings them along to the new branch:

```bash
git switch develop
git pull
git switch -c LD-05-invites
git status
```

`git pull` says `Already up to date.` `git status` shows the tests and the docs, and nothing else:

- **`src/models/Invite.test.ts`** tests the invite model, including the rule that an email can have only one pending invite to a group.
- **`src/lib/invites.test.ts`** tests the helpers that make tokens, decide whether an invite has expired and read invites.
- **`src/app/invites/actions.test.ts`** tests creating, revoking and accepting. Every rejection in the ticket has its own test, and each test checks the result, the database and the one audit event the call wrote.
- **`src/lib/returnTo.test.ts`** tests the check on the page to come back to after signing in.
- **`src/proxy.test.ts`** is your LD-02 test file with two new tests. They check that the proxy sends a signed-out visitor to sign in with the page they wanted.
- **`docs/`** has this guide, the link to it from the ticket, and a new row in the AI log.

Commit the tests first, so your history shows them before the code. Then commit the docs:

```bash
git add src/models/Invite.test.ts src/lib/invites.test.ts src/app/invites/actions.test.ts src/lib/returnTo.test.ts src/proxy.test.ts
git commit -m "test(invites): add failing tests for invites and the return link (LD-05)"

git add docs
git commit -m "docs: add the LD-05 guide (LD-05)"
```

**Check.** Run the tests:

```bash
pnpm test
```

You should see `Test Suites: 5 failed, 12 passed` and `Tests: 2 failed, 136 passed, 138 total`:

- The four new test files fail with `Cannot find module`, because the files they import don't exist yet. A file that can't load runs none of its tests.
- The proxy test file runs, and its two new tests fail, because the proxy doesn't add `returnTo` yet.

Don't run `pnpm typecheck` until step 6. It fails until every file the tests import exists.

## Step 1: A clock, and the invite model

Create `src/lib/clock.ts`:

```ts title="src/lib/clock.ts"
// The current time, for code whose answer depends on it, such as whether an
// invite has expired. Tests replace clock.now with a fixed time:
//
//   jest.spyOn(clock, "now").mockReturnValue(new Date("2027-01-01T09:00:00Z"));
//
// so they give the same result whenever they run.
export const clock = {
  now: (): Date => new Date(),
};
```

**Why**

- **The ticket says the expiry tests mustn't depend on the real clock.** Code that calls `new Date()` itself can only be tested by waiting, or by faking the time for the whole test file. Asking `clock.now()` instead gives the tests one place to set the time.
- **It's an object with a `now` property, not `export function now()`.** `jest.spyOn(clock, "now")` replaces a property of an object. Every file that imports `clock` gets the same object, so the code under test sees the replacement too. An exported function can't be swapped like that after another file has imported it.
- **Only decisions about time use it.** Whether an invite has expired goes through `clock.now()`. Mongoose's `createdAt` and the audit event's `at` keep using the real time, because no rule depends on them.

Create `src/models/Invite.ts`:

```ts title="src/models/Invite.ts"
import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

// Owners invite people as members or viewers, never as owners.
export const INVITE_ROLES = ["member", "viewer"] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];

// An invite starts pending. Accepting it makes it used, and revoking it makes
// it revoked. Once its expiresAt has passed it has expired, but it stays
// pending in the database until a new invite for the same email replaces it
// (see createInvite). So "pending" in the database isn't enough: always check
// expiresAt too.
export const INVITE_STATUSES = [
  "pending",
  "used",
  "revoked",
  "expired",
] as const;
export type InviteStatus = (typeof INVITE_STATUSES)[number];

const inviteSchema = new Schema(
  {
    group: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    // Stored the way User stores emails, so the two compare equal.
    email: { type: String, required: true, trim: true, lowercase: true },
    role: { type: String, enum: INVITE_ROLES, required: true },
    // A hash of the token in the invite link, never the token itself.
    tokenHash: { type: String, required: true, unique: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    expiresAt: { type: Date, required: true },
    status: {
      type: String,
      enum: INVITE_STATUSES,
      required: true,
      default: "pending",
    },
  },
  { timestamps: true },
);

// At most one pending invite per email per group. MongoDB enforces it, so two
// requests at the same moment can't both create one. Used, revoked and
// expired invites aren't in the index, so they never block a new invite.
inviteSchema.index(
  { group: 1, email: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } },
);

export type InviteFields = InferSchemaType<typeof inviteSchema>;

// Reuse the model if it already exists, as in User.ts.
export const Invite: Model<InviteFields> =
  (mongoose.models.Invite as Model<InviteFields> | undefined) ??
  mongoose.model<InviteFields>("Invite", inviteSchema);
```

**Why**

- **Only `member` and `viewer`.** Inviting someone as an owner is out of scope. The schema refuses `owner` even if someone sends it from a changed form, and the action checks it too (step 4), so the user gets a message instead of a database error.
- **An invite past its `expiresAt` is still `pending` in the database.** Expiring isn't something that happens: nothing runs at the moment an invite turns 7 days old. So "still pending" always means "status is `pending` *and* `expiresAt` is in the future". Step 3 puts that rule in one function. The status `expired` is only written when a new invite for the same email replaces an expired one (step 4).
- **`tokenHash`, never the token.** It's the same idea as `passwordHash`. A copy of the database (a backup, a leaked dump, or anyone with read access) holds no working links.
- **The partial unique index is the "one pending invite per email per group" rule.** MongoDB refuses a second one, so two requests at the same moment can't both create one. That's the same reason LD-03's memberships have a unique index. `partialFilterExpression` limits the index to pending invites. Used, revoked and expired invites aren't in it, so they never stop a new invite.
- **The email is trimmed and lowercased, like `User`'s.** Step 5 compares the two, so they must be stored the same way.

**Check.** Run the model's tests:

```bash
pnpm test src/models/Invite
```

You should see `Tests: 23 passed`.

**Commit.**

```bash
git add src/lib/clock.ts src/models/Invite.ts
git commit -m "feat(invites): add the Invite model and a clock that tests can set (LD-05)"
```

## Step 2: One email rule for sign-up and invites

Create `src/lib/email.ts`:

```ts title="src/lib/email.ts"
import { z } from "zod";

// An email address as the app stores it: trimmed, lowercased and checked.
// Sign-up and invites both use this one definition, so an invite's email
// always matches the account its invitee signs up with.
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address."));
```

Add this function at the end of `src/lib/mongodb.ts`, after `export default dbConnect;`:

```ts title="src/lib/mongodb.ts (add at the end)"
// MongoDB's error code for "this would break a unique index".
export function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}
```

Then change `src/app/signup/actions.ts` to use both. Three things change:

- the imports at the top
- `email: emailSchema` in the schema
- the `isDuplicateKeyError` function at the bottom is removed, because it now lives in `src/lib/mongodb.ts`

The file should look like this:

```ts title="src/app/signup/actions.ts"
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
```

**Why**

- **The ticket says an invite's email is checked and normalised "the same way as at sign-up".** Two copies of a rule drift apart. Say sign-up started trimming spaces and invites didn't: `ann@example.com ` with a space could be invited, but nobody could ever accept it, because no account has that address. With one definition used by both, that can't happen. A test in step 5 signs Cal up as `  CAL@Example.com ` and invites `Cal@EXAMPLE.com  `, and Cal can accept.
- **The schema can't stay in `src/app/signup/actions.ts`.** A `"use server"` file may only export async functions (LD-04), so anything shared goes in `src/lib`.
- **`isDuplicateKeyError` moves for the same reason.** `createInvite` needs it in step 4, and one copy is better than two.
- **Sign-up behaves exactly as before,** so its tests don't change.

**Check.** Run the sign-up tests:

```bash
pnpm test src/app/signup
```

You should see `Tests: 16 passed`, the same as before this step.

**Commit.**

```bash
git add src/lib/email.ts src/lib/mongodb.ts src/app/signup/actions.ts
git commit -m "refactor(auth): share the email rule and the duplicate-key check (LD-05)"
```

## Step 3: Tokens, and reading invites

Create `src/lib/invites.ts`:

```ts title="src/lib/invites.ts"
import { createHash, randomBytes } from "node:crypto";
import { clock } from "@/lib/clock";
import dbConnect from "@/lib/mongodb";
import { Group } from "@/models/Group";
import { Invite, type InviteRole, type InviteStatus } from "@/models/Invite";
import { User } from "@/models/User";

// How long an invite can be accepted for, from when it's created.
export const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

// A new token for an invite link: 32 bytes from the operating system's
// secure random number generator, written as URL-safe text. It has nothing
// to do with the invite's id or anything else, so nobody can guess it or
// work it out.
export function newInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

// The database stores only this hash of the token, so someone who can read
// the database still can't make a working link. A fast hash like SHA-256 is
// enough here: unlike a password, a random 32-byte token can't be found by
// trying likely values.
export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// What an invite is at the moment `now`. A pending invite whose expiresAt
// has passed has expired, whatever the database says.
export function stateOf(
  invite: { status: InviteStatus; expiresAt: Date },
  now: Date,
): InviteStatus {
  if (invite.status === "pending" && invite.expiresAt <= now) return "expired";
  return invite.status;
}

// What to tell someone about an invite that can't be accepted or revoked.
// The invite page shows the same words.
export const INVITE_PROBLEMS = {
  expired: { code: "INVITE_EXPIRED", message: "This invite has expired." },
  revoked: { code: "INVITE_REVOKED", message: "This invite has been revoked." },
  used: { code: "INVITE_USED", message: "This invite has already been used." },
} as const;

// For a token or id that matches no invite. It says nothing more, so a
// made-up link can't be used to find out anything.
export const UNKNOWN_INVITE = {
  code: "INVITE_NOT_FOUND",
  message: "This invite isn't valid.",
} as const;

export type PendingInvite = {
  id: string;
  email: string;
  role: InviteRole;
  invitedBy: string;
  expiresAt: Date;
};

// A group's pending invites, soonest to expire first, each with the name of
// the person who sent it. Only owners may see these, so check the role before
// calling it.
export async function listPendingInvites(
  groupId: string,
): Promise<PendingInvite[]> {
  await dbConnect();
  const invites = await Invite.find({
    group: groupId,
    status: "pending",
    expiresAt: { $gt: clock.now() },
  })
    .select("email role invitedBy expiresAt")
    .sort({ expiresAt: 1 })
    .populate<{ invitedBy: { name: string } | null }>({
      path: "invitedBy",
      select: "name",
      model: User,
    })
    .lean();

  return invites.map((invite) => ({
    id: invite._id.toString(),
    email: invite.email,
    role: invite.role,
    invitedBy: invite.invitedBy?.name ?? "Unknown",
    expiresAt: invite.expiresAt,
  }));
}

export type InviteForLink = {
  groupName: string;
  role: InviteRole;
  state: InviteStatus;
};

// The invite that a link's token belongs to, or null if there's none. The
// invite page shows this to whoever opens the link, so it holds only what
// the page needs: never the email the invite was sent to.
export async function findInviteByToken(
  token: string,
): Promise<InviteForLink | null> {
  await dbConnect();
  const invite = await Invite.findOne({ tokenHash: hashInviteToken(token) })
    .select("group role status expiresAt")
    .populate<{ group: { name: string } | null }>({
      path: "group",
      select: "name",
      model: Group,
    })
    .lean();
  if (!invite?.group) return null;

  return {
    groupName: invite.group.name,
    role: invite.role,
    state: stateOf(invite, clock.now()),
  };
}
```

**Why**

- **The token is 32 bytes from `randomBytes`, the operating system's secure random number generator.** That's 256 random bits, so nobody can guess one. The ticket says the token mustn't be something anyone can work out, including from the invite's id. Tutorials often use things that look random but aren't:
  - `Math.random()` is predictable once you've seen a few values.
  - A MongoDB ObjectId is mostly a timestamp and a counter, so one id gives away the ones made around it.
  - A hash of the email or the id can be worked out by anyone who knows them.
- **`base64url`** writes the bytes using only letters, digits, `-` and `_`, so the token goes into a URL as it is.
- **SHA-256, not bcrypt.** Passwords use bcrypt because it's slow, which makes guessing likely passwords expensive. Nobody can guess a 256-bit random token, so slowness adds nothing. There's a second reason: bcrypt gives a different hash each time it hashes the same text, so you couldn't look an invite up by its hash. SHA-256 always gives the same hash for the same token.
- **`stateOf` is the only place that decides whether an invite has expired.** The pages and the actions all ask it, so they can't disagree. It uses `<=`: at exactly 7 days, the invite has expired. The tests check one second before, exactly at, and one second after.
- **`INVITE_PROBLEMS` and `UNKNOWN_INVITE` hold the words for the page and the actions,** so the two always say the same thing. The ticket asks for the page to say whether an invite expired, was revoked or was used. A token that matches nothing gets a vague message on purpose: it gives someone trying made-up links nothing to go on.
- **`listPendingInvites` filters on the group, the status and the expiry time, all three.** Leave out the group and an owner sees other groups' invites. Leave out the expiry and expired invites show as pending. The tests check both.
- **Only owners may see the list, and the function doesn't check that.** It can't, because it doesn't know who's asking. The page checks the role before calling it (step 7), the same way pages call `requireMembership()` before reading anything.
- **`populate` fetches only the inviter's name.** Never pass whole user documents around, even though `passwordHash` is `select: false`.
- **`findInviteByToken` returns the group's name, the role and the state, and not the email.** Whoever has the link sees what it returns, and a forwarded link can end up with anyone.

**Check.** Run the helpers' tests:

```bash
pnpm test src/lib/invites
```

You should see `Tests: 22 passed`.

**Commit.**

```bash
git add src/lib/invites.ts
git commit -m "feat(invites): add invite tokens and read invites (LD-05)"
```

## Step 4: Creating and revoking invites

Create `src/app/invites/actions.ts`. Step 5 adds accepting to the same file:

```ts title="src/app/invites/actions.ts"
"use server";

import mongoose from "mongoose";
import { refresh } from "next/cache";
import { z } from "zod";
import { type ActionResult, groupAction, Refused } from "@/lib/actions";
import { clock } from "@/lib/clock";
import { emailSchema } from "@/lib/email";
import {
  hashInviteToken,
  INVITE_LIFETIME_MS,
  INVITE_PROBLEMS,
  newInviteToken,
  stateOf,
  UNKNOWN_INVITE,
} from "@/lib/invites";
import { isDuplicateKeyError } from "@/lib/mongodb";
import { Invite, INVITE_ROLES, type InviteStatus } from "@/models/Invite";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";

function unknownInvite(): Refused {
  return new Refused("rejected", UNKNOWN_INVITE.code, UNKNOWN_INVITE.message);
}

// For an invite that has expired, or been used or revoked.
function unusable(state: Exclude<InviteStatus, "pending">): Refused {
  const { code, message } = INVITE_PROBLEMS[state];
  return new Refused("rejected", code, message);
}

// Changes a pending invite to used or revoked, but only if it's still
// pending: MongoDB checks and changes it in one step. Two requests can both
// read an invite as pending, such as two accepts at the same moment, or an
// accept and a revoke. Only the first changes it. The other is refused with
// what happened to the invite.
async function changePending(
  id: mongoose.Types.ObjectId,
  status: "used" | "revoked",
) {
  const { modifiedCount } = await Invite.updateOne(
    { _id: id, status: "pending" },
    { $set: { status } },
  );
  if (modifiedCount === 1) return;

  const latest = await Invite.findById(id).select("status").lean();
  throw unusable(latest?.status === "revoked" ? "revoked" : "used");
}

// Creating an invite

const create = groupAction({
  name: "invite.create",
  roles: ["owner"],
  schema: z.object({
    email: emailSchema,
    role: z.enum(INVITE_ROLES, "Choose member or viewer."),
  }),
  run: async ({ email, role }, { user, group, setTarget }) => {
    // Someone already in the group doesn't need an invite.
    const invitee = await User.findOne({ email }).select("_id").lean();
    if (
      invitee &&
      (await Membership.exists({ user: invitee._id, group: group.id }))
    ) {
      throw new Refused(
        "rejected",
        "ALREADY_MEMBER",
        "That person is already a member of this group.",
      );
    }

    // An expired invite isn't pending any more, so mark it expired. Then the
    // unique index (see Invite.ts) lets a new one for the same email in.
    const now = clock.now();
    await Invite.updateMany(
      { group: group.id, email, status: "pending", expiresAt: { $lte: now } },
      { $set: { status: "expired" } },
    );

    const token = newInviteToken();
    const invite = await Invite.create({
      group: group.id,
      email,
      role,
      tokenHash: hashInviteToken(token),
      invitedBy: user.id,
      expiresAt: new Date(now.getTime() + INVITE_LIFETIME_MS),
    }).catch((error: unknown) => {
      // The unique index: this email already has a pending invite here.
      if (isDuplicateKeyError(error)) {
        throw new Refused(
          "rejected",
          "ALREADY_INVITED",
          "That email already has a pending invite. Revoke it to send a new one.",
        );
      }
      throw error;
    });

    setTarget("invite", invite._id.toString());
    // The owner sees the link once, now. Only its hash is stored, so nobody
    // can see it again later. NEXTAUTH_URL is the app's own address, checked
    // when the server starts (see src/instrumentation.ts).
    return {
      link: new URL(`/invites/${token}`, process.env.NEXTAUTH_URL).href,
    };
  },
});

export type CreateInviteState = ActionResult<{ link: string }> | null;

export async function createInvite(
  previous: CreateInviteState,
  formData: FormData,
): Promise<CreateInviteState> {
  const result = await create(previous, formData);
  // Show the new invite in the pending list.
  if (result.ok) refresh();
  return result;
}

// Revoking an invite

const revoke = groupAction({
  name: "invite.revoke",
  roles: ["owner"],
  schema: z.object({ inviteId: z.string() }),
  run: async ({ inviteId }, { group, setTarget }) => {
    if (!mongoose.isObjectIdOrHexString(inviteId)) throw unknownInvite();

    // Only this group's invites. Another group's invite isn't found, even by
    // an owner who knows its id.
    const invite = await Invite.findOne({ _id: inviteId, group: group.id })
      .select("status expiresAt")
      .lean();
    if (!invite) throw unknownInvite();
    setTarget("invite", inviteId);

    const state = stateOf(invite, clock.now());
    if (state !== "pending") throw unusable(state);
    await changePending(invite._id, "revoked");
    return { inviteId };
  },
});

export type RevokeInviteState = ActionResult<{ inviteId: string }> | null;

export async function revokeInvite(
  previous: RevokeInviteState,
  formData: FormData,
): Promise<RevokeInviteState> {
  const result = await revoke(previous, formData);
  // Take the invite off the pending list.
  if (result.ok) refresh();
  return result;
}
```

**Why**

- **Both actions are `groupAction`s with `roles: ["owner"]`.** The wrapper checks the session, then the membership, then the role, then the input. A member or a viewer gets `ROLE_NOT_ALLOWED` and someone outside the group gets `NOT_MEMBER`, each with a `denied` audit event. The tests check all of that. Hiding the Invites link from non-owners (step 7) makes the page tidier, but this is the check that matters.
- **The role goes through `z.enum(INVITE_ROLES)`,** so `owner` is refused even though the form never offers it. Anyone can send any value to a server action.
- **"Already a member" looks the person up by email, then looks for their membership in `group.id`.** `group.id` comes from the wrapper's membership check. Never query with the `groupId` from the form.
- **Expired invites are marked `expired` before the new one is created.** Otherwise the unique index would still count an expired invite as pending, and the owner could never invite that email again. Only invites past their expiry time are touched.
- **"Already invited" is the unique index refusing the insert,** not a search for an existing invite first. Two requests at the same moment could both search, both find nothing and both insert. The index lets only one through, and a test sends two at once to check that.
- **`.catch()` on `Invite.create`** turns only a duplicate-key error into a `Refused`. Anything else is thrown again, and the wrapper turns it into `INTERNAL_ERROR` with the details in the server's log.
- **`expiresAt` is `clock.now()` plus 7 days.** With `new Date()` here instead, the test that sets the clock to 1 January 2027 would see a date in 2026.
- **The link is built on the server from `NEXTAUTH_URL`.** It's the app's own address, and `src/instrumentation.ts` checks it when the server starts. Building it in the browser from `window.location` could break: React can render a form's result on the server, for example when the form is sent before the page's JavaScript has loaded, and there's no `window` there.
- **The link is returned once.** Only its hash is stored, so nobody can show it again later, not even the owner. If it's lost, the owner revokes the invite and sends a new one.
- **`refresh()` comes after the wrapper, in `createInvite` and `revokeInvite`.** It reruns the page's server parts, so the pending list shows the change straight away. It only works inside a real Next.js request, so the tests replace it with a mock and check that it was called. Like `redirect()` in LD-04, it goes after the wrapper has returned, never inside `run`.
- **Revoking checks that the id is an ObjectId first.** Anything else would make Mongoose throw a `CastError`. A made-up id is treated as "not found", as `findMembership()` does.
- **Revoking looks for `_id` *and* `group: group.id`.** An owner of one group who knows the id of another group's invite finds nothing. Without the group in the query, any owner could revoke any invite in the app. That kind of bug is called an IDOR, and one of the tests checks for it.
- **`changePending()` changes the status only if it's still `pending`, in one step.** Reading the invite, seeing `pending` and then saving `revoked` would leave a gap. In that gap, the invitee could accept it, and both requests would succeed. With `updateOne({ _id, status: "pending" }, …)`, MongoDB checks and changes the invite as one operation. If something else changed it first, `modifiedCount` is 0 and the action is refused, saying what happened to the invite. Step 5 uses the same function.
- **These refusals are `rejected`, not `denied`.** In LD-04's terms, the owner is allowed to revoke. The invite just can't be revoked any more.

**Check.** Run only the create and revoke tests:

```bash
pnpm test src/app/invites -t "createInvite|revokeInvite"
```

You should see `Tests: 16 skipped, 40 passed, 56 total`. The 16 skipped are the accept tests, for step 5. Without `-t`, they fail with `TypeError: (0 , _actions.acceptInvite) is not a function`.

**Commit.**

```bash
git add src/app/invites/actions.ts
git commit -m "feat(invites): let owners create and revoke invites (LD-05)"
```

## Step 5: Accepting an invite

Accepting needs two more imports in `src/app/invites/actions.ts`:

- `redirect` from `next/navigation`
- `userAction` from `@/lib/actions`

The imports should now look like this:

```ts title="src/app/invites/actions.ts (the imports)"
import mongoose from "mongoose";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  type ActionResult,
  groupAction,
  Refused,
  userAction,
} from "@/lib/actions";
import { clock } from "@/lib/clock";
import { emailSchema } from "@/lib/email";
import {
  hashInviteToken,
  INVITE_LIFETIME_MS,
  INVITE_PROBLEMS,
  newInviteToken,
  stateOf,
  UNKNOWN_INVITE,
} from "@/lib/invites";
import { isDuplicateKeyError } from "@/lib/mongodb";
import { Invite, INVITE_ROLES, type InviteStatus } from "@/models/Invite";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";
```

Then add this at the end of the file:

```ts title="src/app/invites/actions.ts (add at the end)"
// Accepting an invite

// The invitee isn't a member yet, so this is a userAction: it needs only a
// signed-in user. The invite decides the group, and the event is filed
// under it, so the group's owners see every attempt.
const accept = userAction({
  name: "invite.accept",
  schema: z.object({ token: z.string() }),
  run: async ({ token }, { user, setGroup, setTarget }) => {
    const invite = await Invite.findOne({ tokenHash: hashInviteToken(token) })
      .select("group email role status expiresAt")
      .lean();
    if (!invite) throw unknownInvite();

    const groupId = invite.group.toString();
    setGroup(groupId);
    setTarget("invite", invite._id.toString());

    const state = stateOf(invite, clock.now());
    if (state !== "pending") throw unusable(state);

    // An invite is for one email address. Both are stored lowercased, so
    // they compare as they are.
    if (invite.email !== user.email) {
      throw new Refused(
        "denied",
        "WRONG_EMAIL",
        "This invite was sent to a different email address. Sign in with that address to accept it.",
      );
    }

    await changePending(invite._id, "used");
    try {
      await Membership.create({
        user: user.id,
        group: invite.group,
        role: invite.role,
      });
    } catch (error) {
      // Without the membership, the invite must still work, so put it back.
      await Invite.updateOne(
        { _id: invite._id },
        { $set: { status: "pending" } },
      );
      throw error;
    }

    return { groupId };
  },
});

export type AcceptInviteState = ActionResult<{ groupId: string }> | null;

// On success it opens the group's page. redirect() happens here, after the
// wrapper has written the audit event, as in createGroup.
export async function acceptInvite(
  previous: AcceptInviteState,
  formData: FormData,
): Promise<AcceptInviteState> {
  const result = await accept(previous, formData);
  if (result.ok) redirect(`/groups/${result.data.groupId}`);
  return result;
}
```

**Why**

- **It's a `userAction`, not a `groupAction`.** The person accepting isn't a member yet, so there's no membership or role to check. The session is the only thing the wrapper can check, and the invite itself gives the permission. The ticket asks you to decide this and explain it in the PR.
- **`setGroup()` and `setTarget()` are called as soon as the invite is found, before any check can refuse.** That way, a refused attempt is filed under the group too, and LD-10 can show an owner who tried to use their invites and failed. A token that matches nothing has no group to file the event under.
- **The order of the checks is: unknown, then expired, revoked or used, then the email.** Each one has its own test.
- **The wrong email is `denied`, not `rejected`.** In LD-04's terms, it's about who you are, not what you asked for. The invite isn't touched, so the right person can still use it. A test checks exactly that.
- **The emails are compared as they are.** The session's email comes from the account. Both it and the invite's email went through the same rule (step 2) and are stored lowercased.
- **`changePending(invite._id, "used")` comes before creating the membership.** It's the step only one request can win. If the invite is accepted five times at the same moment, all five may read it as pending, but only one changes it. The other four are refused with `INVITE_USED`. A test does exactly that. The membership's unique index from LD-03 is a second line of defence.
- **If saving the membership fails, the invite goes back to `pending`, and the error is thrown again.** That's the same clean-up as LD-03's group creation. The invitee sees `Something went wrong. Try again.`, and the invite still works when they do. There's still a gap: if the server stopped between the two writes, the invite would stay used with no membership. Then the owner would revoke it and invite the person again. Closing that gap needs a transaction, which needs a replica set, as in LD-03.
- **`redirect()` happens after the wrapper,** in `acceptInvite`, as in `createGroup`.

**Check.** Run all the invite action tests:

```bash
pnpm test src/app/invites
```

You should see `Tests: 56 passed`.

**Commit.**

```bash
git add src/app/invites/actions.ts
git commit -m "feat(invites): accept an invite once, for the invited email only (LD-05)"
```

## Step 6: Back to the page you wanted after signing in

Someone who opens an invite link while signed out has to sign in or sign up first, and then should land back on the invite. The proxy remembers where they were going, and the sign-in and sign-up forms take them there.

Create `src/lib/returnTo.ts`:

```ts title="src/lib/returnTo.ts"
// Where to send someone after they sign in or sign up: back to the page they
// were trying to open, which the proxy puts in the returnTo query parameter.
//
// Anyone can make a sign-in link with any returnTo, so it's only followed if
// it leads to a page inside this app. Anything else, such as
// https://evil.example or //evil.example, gives /groups instead. Otherwise a
// link to the real sign-in page could send people on to a fake one.
const FALLBACK = "/groups";

export function safeReturnTo(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return FALLBACK;

  // Work out where the browser would go, starting from a made-up address.
  // A path inside the app stays on it. Anything that leaves it, however it's
  // written, ends up somewhere else.
  const base = "http://loandesk.invalid";
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    return FALLBACK;
  }
  if (url.origin !== base) return FALLBACK;

  return url.pathname + url.search + url.hash;
}
```

Replace the contents of `src/proxy.ts`. Only the `if (!token)` part changes:

```ts title="src/proxy.ts"
import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

export async function proxy(request: NextRequest) {
  // Reads the session cookie and checks its signature with NEXTAUTH_SECRET.
  // A missing, forged, malformed or expired token gives null
  const token = await getToken({ req: request });
  if (!token) {
    // Send them to sign in, then back to the page they asked for.
    const signIn = new URL("/signin", request.url);
    signIn.searchParams.set(
      "returnTo",
      request.nextUrl.pathname + request.nextUrl.search,
    );
    return NextResponse.redirect(signIn);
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

Replace the contents of `src/app/signin/page.tsx`:

```tsx title="src/app/signin/page.tsx"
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
```

In `src/app/signin/SignInForm.tsx`, three things change:

- the comment above the function is new
- the function now takes `returnTo`
- `router.push("/groups")` becomes `router.push(returnTo)`

```tsx title="src/app/signin/SignInForm.tsx"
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
```

Replace the contents of `src/app/signup/page.tsx`:

```tsx title="src/app/signup/page.tsx"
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
```

In `src/app/signup/SignUpForm.tsx`, the same three things change. The `router.push()` call is different, and it now goes over several lines:

```tsx title="src/app/signup/SignUpForm.tsx"
"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import Field from "@/components/Field";
import { signUp, type SignupState } from "./actions";

type FormState = {
  result: SignupState;
  // What was typed, so a mistake doesn't empty the form. Never the password.
  name: string;
  email: string;
};

const initialState: FormState = { result: null, name: "", email: "" };

// returnTo is where to go once signed in. The page has already checked that
// it's a path inside the app.
export function SignUpForm({ returnTo }: { returnTo: string }) {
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
      router.push(
        signedIn?.ok
          ? returnTo
          : `/signin?${new URLSearchParams({ returnTo })}`,
      );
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

**Why**

- **The proxy puts the page in `returnTo`, with its query string.** Before, it sent everyone to plain `/signin`, and the forms always went on to `/groups`.
- **The ticket says the return link must only lead to a page inside the app.** Anyone can make a link like `https://your-app/signin?returnTo=https://evil.example/signin`. It opens your real sign-in page, so it looks safe. If the app followed `returnTo` blindly, the person would sign in and then land on a copy of your sign-in page that says "Wrong password, try again". Whatever they typed next would go to whoever made the copy. This kind of bug is called an open redirect.
- **"It starts with `/`" isn't enough.** To a browser, `//evil.example` and `/\evil.example` are addresses on another site. `safeReturnTo` doesn't try to list every bad spelling. It works out where the browser would actually go, starting from a made-up address, and follows the link only if it would stay on that address. The tests try every spelling above, and a tab hidden inside one.
- **The page checks `returnTo` on the server and passes the result to the form.** The form only ever gets a path that has been checked.
- **The part that reads `searchParams` is inside `<Suspense>`.** The query string is only known when a request comes in, the same as `params` in LD-03. `pnpm build` now marks `/signin` and `/signup` as `◐` instead of fully static.
- **`<Link href={{ pathname, query }}>`** lets Next.js build and encode the query string for you, so the sign-in and sign-up links keep `returnTo` when you switch between them.
- **After signing up, the form goes to `returnTo`.** If signing in straight after fails, it goes to sign-in and keeps `returnTo`, so the person still ends up back where they were going.

**Check.** Run everything, then the type check. This is the first time since step 0 that it can pass:

```bash
pnpm test
pnpm typecheck
```

You should see `Test Suites: 17 passed` and `Tests: 254 passed`, and the type check passes.

Then try it in the browser with `pnpm dev`:

1. Sign in, open one of your groups, and copy its address. Sign out.
2. Paste the group's address. You land on `/signin?returnTo=%2Fgroups%2F…`.
3. Sign in. You land back on the group's page, not on My groups.
4. Sign out, open <http://localhost:3000/signin?returnTo=https://example.com> and sign in. You land on `/groups`, not on example.com.

**Commit.**

```bash
git add src/lib/returnTo.ts src/proxy.ts src/app/signin src/app/signup
git commit -m "feat(auth): return to the requested page after signing in or up (LD-05)"
```

## Step 7: The owner's invites page

Replace the contents of `src/app/groups/[groupId]/page.tsx`. Only the `{role === "owner" && …}` part is new:

```tsx title="src/app/groups/[groupId]/page.tsx"
import Link from "next/link";
import { Suspense } from "react";
import { requireMembership } from "@/lib/groups";

export default function GroupPage({ params }: PageProps<"/groups/[groupId]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Link href="/groups" className="self-start text-blue-600 underline">
        My groups
      </Link>
      <Suspense fallback={<p>Loading…</p>}>
        <GroupHome params={params} />
      </Suspense>
    </main>
  );
}

// The group id comes from the URL and the user from the session, so this
// part can only run when a request comes in.
async function GroupHome({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);

  return (
    <>
      <h1 className="text-2xl font-bold">{group.name}</h1>
      <p>Your role: {role}</p>
      {role === "owner" && (
        <Link
          href={`/groups/${group.id}/invites`}
          className="self-start text-blue-600 underline"
        >
          Invites
        </Link>
      )}
    </>
  );
}
```

Create `src/app/groups/[groupId]/invites/page.tsx`:

```tsx title="src/app/groups/[groupId]/invites/page.tsx"
import Link from "next/link";
import { Suspense } from "react";
import { requireMembership } from "@/lib/groups";
import { listPendingInvites } from "@/lib/invites";
import { CreateInviteForm } from "./CreateInviteForm";
import { RevokeInviteForm } from "./RevokeInviteForm";

export default function InvitesPage({
  params,
}: PageProps<"/groups/[groupId]/invites">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <Invites params={params} />
      </Suspense>
    </main>
  );
}

async function Invites({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);

  const backLink = (
    <Link
      href={`/groups/${group.id}`}
      className="self-start text-blue-600 underline"
    >
      {group.name}
    </Link>
  );

  // Hiding the link on the group page isn't enough: anyone can type this
  // address. So the page checks the role itself, on the server.
  if (role !== "owner") {
    return (
      <>
        {backLink}
        <h1 className="text-2xl font-bold">Invites</h1>
        <p>Only the group&apos;s owners can see and send invites.</p>
      </>
    );
  }

  const invites = await listPendingInvites(group.id);

  return (
    <>
      {backLink}
      <h1 className="text-2xl font-bold">Invites</h1>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">Invite someone</h2>
        <CreateInviteForm groupId={group.id} />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">Pending invites</h2>
        {invites.length === 0 ? (
          <p>No pending invites.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {invites.map((invite) => (
              <li
                key={invite.id}
                className="flex items-start justify-between gap-4"
              >
                <div>
                  <p className="font-medium">{invite.email}</p>
                  <p className="text-sm text-zinc-600">
                    {invite.role}, invited by {invite.invitedBy}, expires{" "}
                    <time dateTime={invite.expiresAt.toISOString()}>
                      {invite.expiresAt.toLocaleString("en-GB", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </time>
                  </p>
                </div>
                <RevokeInviteForm
                  groupId={group.id}
                  inviteId={invite.id}
                  email={invite.email}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
```

Create `src/app/groups/[groupId]/invites/CreateInviteForm.tsx`:

```tsx title="src/app/groups/[groupId]/invites/CreateInviteForm.tsx"
"use client";

import { useActionState } from "react";
import { createInvite } from "@/app/invites/actions";
import Field from "@/components/Field";

export function CreateInviteForm({ groupId }: { groupId: string }) {
  const [state, formAction, pending] = useActionState(createInvite, null);
  const failure = state?.ok === false ? state : null;
  const role = failure?.values.role ?? "member";
  const roleError = failure?.fieldErrors?.role?.[0];

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="groupId" value={groupId} />
      <Field
        name="email"
        label="Email"
        type="email"
        defaultValue={failure?.values.email}
        error={failure?.fieldErrors?.email?.[0]}
      />
      <fieldset className="flex flex-col gap-1">
        <legend className="font-medium">Role</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="role"
            value="member"
            defaultChecked={role === "member"}
          />
          Member
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="role"
            value="viewer"
            defaultChecked={role === "viewer"}
          />
          Viewer
        </label>
        {roleError && <p className="text-sm text-red-600">{roleError}</p>}
      </fieldset>
      {failure && !failure.fieldErrors && (
        <p role="alert" className="text-sm text-red-600">
          {failure.message}
        </p>
      )}
      {state?.ok && (
        <div role="status" className="flex flex-col gap-1">
          <label htmlFor="invite-link">
            Invite created. Send this link to the person you invited:
          </label>
          <input
            id="invite-link"
            readOnly
            value={state.data.link}
            className="rounded border border-zinc-400 px-3 py-2 font-mono text-sm"
          />
          <p className="text-sm text-zinc-600">
            It works once, for 7 days. You won&apos;t be able to see it again.
          </p>
        </div>
      )}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {pending ? "Creating…" : "Create invite"}
      </button>
    </form>
  );
}
```

Create `src/app/groups/[groupId]/invites/RevokeInviteForm.tsx`:

```tsx title="src/app/groups/[groupId]/invites/RevokeInviteForm.tsx"
"use client";

import { useActionState } from "react";
import { revokeInvite } from "@/app/invites/actions";

type Props = { groupId: string; inviteId: string; email: string };

export function RevokeInviteForm({ groupId, inviteId, email }: Props) {
  const [state, formAction, pending] = useActionState(revokeInvite, null);

  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="inviteId" value={inviteId} />
      <button
        type="submit"
        disabled={pending}
        aria-label={`Revoke the invite for ${email}`}
        className="rounded border border-red-600 px-3 py-1 text-sm text-red-600 disabled:opacity-50"
      >
        {pending ? "Revoking…" : "Revoke"}
      </button>
      {state?.ok === false && (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      )}
    </form>
  );
}
```

**Why**

- **The Invites link shows only for owners, and the page checks the role again itself.** Hiding a link is for tidiness: anyone can type the address. The page checks the role on the server before it reads any invites. A member is told the page is for owners, and someone outside the group gets the not-found page from `requireMembership()`. The actions in step 4 check the role a third time, because a form can be sent without the page.
- **`listPendingInvites(group.id)`** uses the id from `requireMembership()`, which checked the membership. It doesn't use the one from the URL.
- **`<time dateTime>`** keeps the exact time in a standard form that programs can read, next to the readable date. The date is formatted on the server, in the server's time zone.
- **The hidden `groupId` is only a claim.** The wrapper checks that the person sending the form is an owner of that group.
- **The role is two radio buttons, not a drop-down.** After an action, React resets the form to each field's default. The page passes in what was typed as the new default, so a mistake doesn't wipe the form. That works for text boxes and radio buttons, but a drop-down keeps the default it had when the page first loaded. With a drop-down, choosing Viewer and mistyping the email would quietly switch the role back to Member.
- **The link is in a read-only text box,** so the owner can select it and copy it. It sits inside `role="status"`, so a screen reader announces it when it appears.
- **Each pending invite has its own revoke form,** with its own `useActionState`, so a refusal shows next to the right invite. The `aria-label` names the email, so a screen reader can tell the Revoke buttons apart.

**Check.** Lint and type-check:

```bash
pnpm lint
pnpm typecheck
```

Both pass. Then, with `pnpm dev` running, try it in the browser:

1. Open a group you own. Under "Your role: owner" there's an **Invites** link. Open it: "No pending invites."
2. Invite `  Ann@Example.COM ` as a Member. The invite link appears, and the pending list shows `ann@example.com`, `member`, your name and an expiry date 7 days from now. Copy the link somewhere: you'll need it in step 8.
3. Invite `not-an-email` as a Viewer. "Enter a valid email address." appears under the field, and Viewer is still selected.
4. Invite `ann@example.com` again. You see "That email already has a pending invite. Revoke it to send a new one."
5. Invite your own email. You see "That person is already a member of this group."
6. Invite `cal@example.com`, copy its link too, then press its **Revoke** button. It disappears from the list.
7. Look at the invites in `mongosh`:

   ```js
   db.invites.find({}, { email: 1, status: 1, tokenHash: 1 })
   ```

   Ann's invite is `pending` and Cal's is `revoked`. Each `tokenHash` is 64 hexadecimal characters, and neither matches the end of its link.

**Commit.**

```bash
git add "src/app/groups/[groupId]"
git commit -m "feat(invites): add the owner's invites page (LD-05)"
```

The quotes stop your shell from treating `[groupId]` as a pattern.

## Step 8: The invite page

Create `src/app/invites/[token]/page.tsx`:

```tsx title="src/app/invites/[token]/page.tsx"
import Link from "next/link";
import { Suspense } from "react";
import {
  findInviteByToken,
  INVITE_PROBLEMS,
  UNKNOWN_INVITE,
} from "@/lib/invites";
import { getCurrentUser } from "@/lib/session";
import { AcceptInviteForm } from "./AcceptInviteForm";

export default function InvitePage({ params }: PageProps<"/invites/[token]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <InviteDetails params={params} />
      </Suspense>
    </main>
  );
}

async function InviteDetails({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  // The proxy sends signed-out visitors to sign in and then back here, so
  // there's always a user by now.
  const user = await getCurrentUser();
  const invite = await findInviteByToken(token);

  if (!invite) return <Problem message={UNKNOWN_INVITE.message} />;
  if (invite.state !== "pending") {
    return <Problem message={INVITE_PROBLEMS[invite.state].message} />;
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Join {invite.groupName}</h1>
      <p>
        You&apos;ve been invited to join {invite.groupName} as a {invite.role}.
      </p>
      <p className="text-sm text-zinc-600">
        You&apos;re signed in as {user.email}.
      </p>
      <AcceptInviteForm token={token} />
    </>
  );
}

// An invite that can't be accepted. The page says why, and nothing about
// the group.
function Problem({ message }: { message: string }) {
  return (
    <>
      <h1 className="text-2xl font-bold">Invite</h1>
      <p>{message}</p>
      <Link href="/groups" className="self-start text-blue-600 underline">
        My groups
      </Link>
    </>
  );
}
```

Create `src/app/invites/[token]/AcceptInviteForm.tsx`:

```tsx title="src/app/invites/[token]/AcceptInviteForm.tsx"
"use client";

import { useActionState } from "react";
import { acceptInvite } from "../actions";

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(acceptInvite, null);

  // acceptInvite only comes back when something went wrong. When it works,
  // it opens the group's page instead.
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      {state?.ok === false && (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {pending ? "Joining…" : "Accept invite"}
      </button>
    </form>
  );
}
```

**Why**

- **`getCurrentUser()` is a second line of defence.** The proxy has already sent signed-out visitors to sign in, with the invite as `returnTo`.
- **An invite that can't be used gets one sentence, and nothing about the group.** Only a pending invite shows the group's name and the role, because the invitee needs to know what they're joining.
- **"You're signed in as …" helps with the wrong-email case** without saying which email the invite was for. Someone signed in with the wrong account can see that for themselves.
- **The page doesn't decide, the action does.** The page may be out of date by the time the button is pressed: the invite may have expired, or been used in another tab. So the action checks everything again (step 5), and the form shows its message.
- **The token travels in a hidden field.** It's already in the address, so this gives nothing away, and the action never trusts anything the page worked out.

**Check.** Lint and type-check again, then try the whole journey in the browser with `pnpm dev`:

```bash
pnpm lint
pnpm typecheck
```

1. Go to My groups and sign out. Then open Ann's link from step 7. You land on the sign-in page, and its address has `returnTo=%2Finvites%2F…`.
2. Choose **Sign Up**, and create an account with a different email, such as `otto@example.com`. You land back on the invite: "Join …", with the group's name and "as a member".
3. Press **Accept invite**. You see "This invite was sent to a different email address. Sign in with that address to accept it." The invite is still in the owner's pending list.
4. Go to My groups and sign out. Open Ann's link again, and sign up as `ann@example.com`. Press **Accept invite**. You land on the group's page with "Your role: member", and there's no Invites link.
5. Type the group's invites address, ending in `/invites`. You see "Only the group's owners can see and send invites."
6. Open Ann's link again: "This invite has already been used." Open Cal's link: "This invite has been revoked." Open <http://localhost:3000/invites/made-up>: "This invite isn't valid."
7. Look at the newest audit events in `mongosh`:

   ```js
   db.auditevents.find({ action: /^invite\./ }).sort({ at: -1 }).limit(2)
   ```

   The newest is `invite.accept` with outcome `success`. The one before is `invite.accept`, `denied`, `WRONG_EMAIL`, with Otto as the actor. Both have the group's id as `group` and the invite as `target`, and neither contains the token.

After accepting, the group's page shows "Loading…" for a moment before your role appears. That's normal: the parts that depend on who you are arrive just after the rest of the page.

**Commit.**

```bash
git add "src/app/invites/[token]"
git commit -m "feat(invites): add the invite page (LD-05)"
```

## Step 9: Final checks and the pull request

Run all four checks. They must all pass:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

The build lists `/groups/[groupId]/invites` and `/invites/[token]` as `◐`. `/signin` and `/signup` are `◐` now too, because they read `returnTo` (step 6).

Then go through the **Definition of done** in the [epic](../tickets/LD-00-epic.md). In particular:

- No `console.log`, commented-out code or stray TODOs.
- `git status` shows nothing left over.

Push the branch and open the PR against `develop`:

```bash
gh auth status    # the active account must be your personal one, not your work one
git push -u origin LD-05-invites
gh pr create --base develop --title "LD-05: Invites"
```

Fill in the PR template from the epic. These are the decisions in this ticket that a reviewer will want to see under **Decisions and open questions**:

- **Accepting is a `userAction`.** The invitee isn't a member yet, so the invite gives the permission. The action checks the token, the state and the email, and files the audit event under the invite's group, refused attempts included. The ticket asks for this explanation.
- **Tokens are 32 random bytes, and only their SHA-256 hash is stored.** The owner sees the link once, when the invite is created.
- **One pending invite per email per group is a partial unique index,** so two requests at the same moment can't both create one. An expired invite is marked `expired` when a new one replaces it.
- **The time comes from `clock.now()`,** so the tests check the 7-day mark exactly. At exactly 7 days, an invite has expired.
- **Status changes only happen if the invite is still pending, in one step** (`changePending()`). Of several accepts at the same moment, one succeeds, and an accept and a revoke can't both succeed.
- **If the membership can't be saved, the invite is put back to pending.** Without a transaction, a server stopping between the two writes would leave the invite used and no membership. That's the same open question as LD-03's group creation.
- **A wrong email is `denied`, and the invite still works for the right person.** The invite page never shows which email an invite was for.
- **Revoking looks the invite up within the owner's group,** so another group's invite id isn't found.
- **`returnTo` only leads to pages inside the app.** The proxy sets it, and the sign-in and sign-up pages check it on the server.
- **The email rule and the duplicate-key check moved to `src/lib`.** Sign-up uses them too, because the ticket asks for the same email rule as sign-up.
- **Open question: the invite page shows the group's name to whoever has a valid link.** The invitee needs to know what they're joining, but a forwarded link shows it to someone else. Is that acceptable?
- **Still open from LD-04:** a form sent after the session has ended is stopped by the proxy with no message, and no audit event. On the invite page, that would happen if the session expired before pressing Accept.

In **AI use**, say three things:

- you followed this guide, which Claude wrote
- Claude wrote the tests
- both are logged in `docs/ai-log.md`

Then tell me the PR is ready, and I'll review it.

## When something goes wrong

| What you see | Where to look |
|---|---|
| `Cannot find module './Invite' from 'src/models/Invite.test.ts'`, or the same for `./clock`, `./actions` or `./returnTo` | Expected until the step that creates that file. After that step, the file is missing or has a different name or folder. Jest names it relative to the folder it looked in. |
| `TypeError: (0 , _actions.acceptInvite) is not a function` | Expected in step 4, because accepting is step 5. Run step 4's check with `-t "createInvite\|revokeInvite"`. |
| `error TS2305: Module '"@/app/invites/actions"' has no exported member 'acceptInvite'.` or `error TS2307: Cannot find module '@/lib/returnTo'` from `pnpm typecheck` | Expected until steps 5 and 6. The type check can only pass from step 6. |
| `error TS2741: Property 'returnTo' is missing in type '{}' but required in type '{ returnTo: string; }'.` | A page still renders `<SignInForm />` or `<SignUpForm />` without `returnTo`. Update the `page.tsx` next to the form too (step 6). |
| A revoke test gets `"code": "INTERNAL_ERROR"` instead of `INVITE_NOT_FOUND`, and the output shows `CastError: Cast to ObjectId failed for value "not-an-id"` | The `mongoose.isObjectIdOrHexString(inviteId)` check at the start of revoke's `run` is missing. |
| "refreshes the page, so the new invite shows in the pending list" fails with `Expected number of calls: 1` and `Received number of calls: 0` | `createInvite` doesn't call `refresh()` after a successful result. |
| "makes the invite expire exactly 7 days after it's created" shows a date in 2026 | The action uses `new Date()` instead of `clock.now()`. The tests set the clock to 1 January 2027. |
| "…accepted five times at the same moment" fails with `INTERNAL_ERROR` | `changePending`'s `updateOne` is missing `status: "pending"` in its filter, so more than one request gets past it. |
| `Only async functions are allowed to be exported in a "use server" file.` from `pnpm build` | Something other than an async function is exported from `src/app/invites/actions.ts` or `src/app/signup/actions.ts`, such as a schema or a constant. Shared things go in `src/lib`. Exporting a `type` is fine. |
| In the browser, inviting an email again after revoking its invite says "That email already has a pending invite", but the tests pass | Your development database still has the index from an earlier version of `Invite.ts`, such as one typed without `partialFilterExpression`. Mongoose creates missing indexes but never changes one that exists. In `mongosh`, run `db.invites.dropIndex("group_1_email_1")`, then restart `pnpm dev`. The tests use a new database every time, so they never see the old index. |
| After accepting, the group's page shows "Loading…" for a moment | Normal. See the end of step 8. |

## If you look at other tutorials

- **NextAuth's `callbackUrl`.** Many tutorials pass `callbackUrl` to `signIn()` and let NextAuth do the redirect, and NextAuth checks it against `NEXTAUTH_URL`. Your forms call `signIn()` with `redirect: false` (LD-02) and navigate themselves, so they check `returnTo` themselves, in `safeReturnTo`.
- **`jest.useFakeTimers()` and `jest.setSystemTime()`.** These fake the time for the whole test file, including the timers the MongoDB driver uses, which can make database calls hang. The `clock` object fakes the time only for the code that asks for it.
- **Tokens from `Math.random()`, `Date.now()` or a database id.** All three can be predicted. Use `randomBytes`.
- **Storing the token as it is.** Common in tutorials. Store a hash, as with passwords, and look the invite up by the hash.
- **`revalidatePath()` after an action.** It works too, but Next.js 16's docs recommend `refresh()` for "show the current page again". `revalidatePath()` is for when cached data used by other pages changed.
- **`useSearchParams()` in the form, instead of `searchParams` in the page.** It also works, and it also needs `<Suspense>` with Cache Components. But then the check runs in the browser, after the page has loaded. Checking on the server keeps it in one place, next to the proxy that sets it.
