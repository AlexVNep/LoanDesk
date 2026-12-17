# LD-04 guide: one wrapper for every server action, with role checks and audit events

This guide takes you through [LD-04](../tickets/LD-04-action-wrapper-audit.md) one step at a time. By the end, the project has one wrapper that every server action goes through, and each call writes one audit event. The wrapper does the same checks every time, in the same order: who is signed in, whether they're a member of the group, whether their role is allowed, and whether the input is valid. The create-group action from LD-03 is the first to use it.

LD-05 to LD-10 each add actions: invites, equipment, bookings. None of them checks the session or membership by hand. They all go through what you build today, so a mistake here would be repeated in every one of them. Take your time over the **Why** sections.

## How to use this guide

- Do the steps in order. Each one builds on the one before.
- Type the code rather than pasting it. It's slower, but you notice the details, and the details are what the review looks at.
- Read the **Why** under each piece of code before you move on. In your PR you should be able to explain every line in your own words.
- Each step ends with a **Check**. Don't start the next step until it passes. If it doesn't, compare your files with the guide line by line, then look at [When something goes wrong](#when-something-goes-wrong). If you're still stuck, send me the command you ran and its full output.
- Each step ends with a **Commit**, so your history shows the work in small pieces.

The tests are already written. You make them pass, one step at a time.

## How the pieces fit together

1. An **audit event** records one call to one action: who made it, in which group, what the action was, what it worked on, how it ended, and why. It ends in one of four ways: `success`, `denied`, `rejected` or `error`. Nothing in the app ever changes or deletes an event.
2. A server action is now built with **`groupAction()`** for anything inside a group, or **`userAction()`** for the rare action that isn't, like creating a group. You give it the action's name, the roles allowed to run it, a Zod schema for the input, and the code to run. The wrapper does everything else:
   1. It checks who is signed in, from the session.
   2. For a group action, it checks that they're a member of the group the form names, and that their role is one of the allowed roles.
   3. It validates the input.
   4. Only if all of that passes does it run your code.
   5. It writes exactly one audit event, however the call ended.
   6. It returns an **`ActionResult`**: either `{ ok: true, data }`, or `{ ok: false, code, message, … }` with a message that's safe to show.
3. **Pages and actions use the same membership check.** The ticket asks for a helper that server components use to read group data. You already have it: `requireMembership()` from LD-03. It calls `findMembership()`, and so does the wrapper, so a page and an action can never disagree about who is a member. One of the tests checks exactly that.
4. **`createGroup` moves onto the wrapper.** There's no group to be a member of until it exists, so it's a `userAction`.

## What you'll build

| Step | Files | What they do |
|---|---|---|
| 1 | `src/models/AuditEvent.ts` | The audit event model, which refuses changes and deletes |
| 2 | `src/lib/session.ts` | `getSessionUser()`: the signed-in user, or `null` |
| 3 | `src/lib/actions.ts` | The wrapper: `groupAction`, `userAction`, `ActionResult` and `Refused` |
| 4 | `src/app/groups/actions.ts`, `src/app/groups/CreateGroupForm.tsx` | Creating a group, through the wrapper |
| 5 | | Final checks and the pull request |

## Step 0: Get ready

Your LD-03 PR is merged, so start the new branch from an up-to-date `develop`. The new test files and docs are already in your working copy, and `git switch -c` brings them along to the new branch:

```bash
git switch develop
git pull
git switch -c LD-04-action-wrapper-audit
git status
```

`git status` shows the tests and docs, and nothing else:

- **`src/models/AuditEvent.test.ts`** tests the audit event model, including that it can't be changed or deleted.
- **`src/lib/actions.test.ts`** tests the wrapper on its own, as the ticket asks. It defines two small actions that exist only in the test file. Each outcome has its own test, and each test checks both the result and the one audit event the call wrote.
- **`src/app/groups/actions.test.ts`** is LD-03's create-group test file, changed for the wrapper. The create-group action now returns the wrapper's result instead of `{ error, name }`, and each call writes an audit event.
- **`docs/`** has this guide, the link to it from the ticket, and a new row in the AI log.

Commit the tests first, so your history shows them before the code. Then commit the docs:

```bash
git add src/models/AuditEvent.test.ts src/lib/actions.test.ts src/app/groups/actions.test.ts
git commit -m "test(actions): add failing tests for the action wrapper and audit events (LD-04)"

git add docs
git commit -m "docs: add the LD-04 guide (LD-04)"
```

**Check.** Run the tests:

```bash
pnpm test
```

You should see `Test Suites: 3 failed, 10 passed` and `Tests: 93 passed`. The three test files above fail with `Cannot find module`, because they import files that don't exist yet. A file that can't load runs none of its tests, so only the other 93 are counted.

Don't run `pnpm typecheck` until step 3. It fails until every file the tests import exists.

## Step 1: The audit event model

Create `src/models/AuditEvent.ts`:

```ts title="src/models/AuditEvent.ts"
import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

export const OUTCOMES = ["success", "denied", "rejected", "error"] as const;
export type Outcome = (typeof OUTCOMES)[number];

// The thing an action worked on, such as { type: "group", id: <its id> }.
const targetSchema = new Schema(
  {
    type: { type: String, required: true },
    id: { type: Schema.Types.ObjectId, required: true },
  },
  { _id: false },
);

const auditEventSchema = new Schema({
  at: { type: Date, required: true, default: Date.now },
  // Empty when nobody was signed in.
  actor: { type: Schema.Types.ObjectId, ref: "User", default: null },
  // Empty when the request didn't name a valid group.
  group: { type: Schema.Types.ObjectId, ref: "Group", default: null },
  action: { type: String, required: true },
  target: { type: targetSchema, default: null },
  outcome: { type: String, enum: OUTCOMES, required: true },
  // A short code such as NOT_MEMBER. Empty for a success.
  reason: { type: String, default: null },
});

// Audit events are append-only. These hooks make every Mongoose call that
// would change or delete one fail, so a mistake in our own code can't rewrite
// history. (Anyone with direct access to the database still could.)
auditEventSchema.pre(
  [
    "updateOne",
    "updateMany",
    "replaceOne",
    "findOneAndUpdate",
    "findOneAndReplace",
    "findOneAndDelete",
    "deleteOne",
    "deleteMany",
  ],
  () => {
    throw new Error("Audit events can't be changed or deleted.");
  },
);

auditEventSchema.pre("save", function () {
  if (!this.isNew) {
    throw new Error("Audit events can't be changed or deleted.");
  }
});

export type AuditEventFields = InferSchemaType<typeof auditEventSchema>;

export const AuditEvent: Model<AuditEventFields> =
  (mongoose.models.AuditEvent as Model<AuditEventFields> | undefined) ??
  mongoose.model<AuditEventFields>("AuditEvent", auditEventSchema);
```

**Why**

- **The fields are the ticket's table.** `actor` and `group` can be empty, because some calls are made by nobody or name no group: a signed-out call, or a form that names no valid group. Those calls still get an event, with the empty field left `null`.
- **`target` has its own small schema.** Mongoose reads a key called `type` as "this field's type". If you write `target: { type: String, id: … }` inline, Mongoose decides that `target` is a string, and saving `{ type: "equipment", id }` fails with `Cast to string failed`. A separate schema makes `type` an ordinary field. `_id: false` stops Mongoose giving the target an id of its own, which it doesn't need.
- **`reason` is a short code, such as `NOT_MEMBER`, not a sentence.** Codes are stable, so LD-10 can filter by them. They also never contain anything the user typed. Audit events must never hold passwords, hashes or invite tokens, and the simplest way to make sure is to never store input at all.
- **There are no `timestamps`.** `timestamps` adds `createdAt` and `updatedAt`, but an event is never updated, so `updatedAt` would mean nothing. `at` is when the event was written.
- **The hooks make the model append-only.** A `pre` hook runs before a Mongoose call, and if it throws, the call fails. The list covers every Mongoose call that changes or deletes documents. `findByIdAndUpdate` and `findByIdAndDelete` are covered too, because Mongoose runs them as `findOneAndUpdate` and `findOneAndDelete`. The `save` hook lets an event be saved once, when `this.isNew` is true, and refuses any later save. This guards against mistakes in our own code. It doesn't stop someone with direct access to the database, and the tests use exactly that to empty the collection between tests.
- **The list of calls goes straight into `pre()`.** If you move it into a constant with `as const`, TypeScript rejects it with `No overload matches this call`.
- **There's no index yet.** LD-10 lists a group's events, newest first, and adds the index that query needs.

**Check.**

```bash
pnpm test src/models/AuditEvent
```

You should see `Tests: 12 passed`.

**Commit.**

```bash
git add src/models/AuditEvent.ts
git commit -m "feat(audit): add the AuditEvent model (LD-04)"
```

## Step 2: The session user, or nobody

Replace all of `src/lib/session.ts` with:

```ts title="src/lib/session.ts"
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions, type SessionUser } from "@/lib/auth";

// Who is making this request, read from the signed session cookie, or null
// when nobody is signed in. Server code always gets the user from here,
// never from anything the browser sends.
export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getServerSession(authOptions);
  return session?.user.id ? session.user : null;
}

// The same, for pages: with no valid session it sends the visitor to sign in.
export async function getCurrentUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/signin");
  return user;
}
```

**Why**

- **The wrapper needs an answer, not a redirect.** `getCurrentUser()` sends a signed-out visitor to `/signin` by calling `redirect()`, and `redirect()` works by throwing. In a page that's what you want. In the wrapper it would skip the audit event and the result. `getSessionUser()` returns `null` instead, so the wrapper can record the call and return a `NOT_SIGNED_IN` result.
- **`getCurrentUser()` now uses it,** so the session is read in one place. Pages behave exactly as before.

**Check.** Pages still send signed-out visitors to sign in:

```bash
pnpm test src/lib/groups
```

You should see `Tests: 10 passed`.

**Commit.**

```bash
git add src/lib/session.ts
git commit -m "refactor(auth): add getSessionUser for code that must not redirect (LD-04)"
```

## Step 3: The wrapper

This is the longest file in the ticket, so it comes in four parts. Create `src/lib/actions.ts`, type part 1, and add each later part below the one before, leaving one blank line between them. Read each part's **Why** before you type the next one.

### Part 1: what callers see

```ts title="src/lib/actions.ts (part 1 of 4)"
import mongoose from "mongoose";
import { z } from "zod";
import type { SessionUser } from "@/lib/auth";
import { findMembership } from "@/lib/groups";
import dbConnect from "@/lib/mongodb";
import { getSessionUser } from "@/lib/session";
import { AuditEvent, type Outcome } from "@/models/AuditEvent";
import type { Role } from "@/models/Membership";

// Every server action that changes data is built with groupAction() or
// userAction(). Each call:
//   1. checks who is signed in, from the session;
//   2. for a group action, checks they're a member with an allowed role;
//   3. validates the form against the action's Zod schema;
//   4. runs the action only if all of that passed;
//   5. writes exactly one audit event, whatever happened;
//   6. returns an ActionResult. It never throws.

// What the form gets back.
export type ActionResult<Data> =
  | { ok: true; data: Data }
  | {
      ok: false;
      // A short code such as NOT_MEMBER. The audit event's reason is the same.
      code: string;
      // Safe to show the user: never a stack trace or a database message.
      message: string;
      // For INVALID_INPUT: each field's messages, by field name.
      fieldErrors?: Partial<Record<string, string[]>>;
      // The text the form sent, so the form can show it again.
      values: Record<string, string>;
    };

// The thing an action worked on, for the audit event.
export type Target = { type: string; id: string };

// Throw this from an action when one of its own rules says no: "rejected"
// for a business rule, such as an overlapping booking, and "denied" for a
// permission that depends on the record, such as cancelling someone else's
// booking. The caller gets the code and the message.
export class Refused extends Error {
  readonly outcome: "denied" | "rejected";
  readonly code: string;

  constructor(outcome: "denied" | "rejected", code: string, message: string) {
    super(message);
    this.name = "Refused";
    this.outcome = outcome;
    this.code = code;
  }
}

// What a group action gets besides its input. The group and the role come
// from the database, after the membership check: query with group.id, never
// with an id from the form.
export type GroupContext = {
  user: SessionUser;
  group: { id: string; name: string };
  role: Role;
  setTarget: (type: string, id: string) => void;
};

// What an action that isn't in a group yet gets, such as creating one.
export type UserContext = {
  user: SessionUser;
  setTarget: (type: string, id: string) => void;
  setGroup: (id: string) => void;
};

const MESSAGES = {
  NOT_SIGNED_IN: "You're not signed in. Sign in and try again.",
  NOT_MEMBER: "This group doesn't exist, or you're not a member of it.",
  ROLE_NOT_ALLOWED: "Your role in this group doesn't allow that.",
  INVALID_INPUT: "Check the fields marked below.",
  INTERNAL_ERROR: "Something went wrong. Try again.",
};
```

**Why**

- **There's no `"use server"` at the top.** This file exports a class and functions that build actions, and a `"use server"` file may only export async functions. With the directive, `pnpm build` fails with `Only async functions are allowed to be exported in a "use server" file.` The actions built with it live in `"use server"` files, like `src/app/groups/actions.ts` in step 4.
- **`ActionResult` is a union with `ok` as the switch.** After `if (result.ok)`, TypeScript knows `data` is there. Otherwise it knows `code` and `message` are. Every form in the project reads results the same way.
- **`code` and the audit event's `reason` are the same.** When a user reports "it said NOT_MEMBER", you can find the matching event.
- **`message` is always safe to show.** It's one of the fixed `MESSAGES`, or a message an action chose itself through `Refused`. It's never an error's own text, which could include a stack trace or a database message.
- **`values` gives the form back what was typed.** React empties a form after its action runs, so without `values` the user would lose their input every time they got an error. LD-03's `{ error, name }` did the same for one field. This does it for every field.
- **`Refused` is for an action's own rules.** The wrapper checks the role, but some rules depend on the record too, such as "the creator or an owner can cancel a booking" (LD-09). The action checks those itself and throws `Refused`: `"denied"` for a permission, `"rejected"` for a business rule such as an overlapping booking (LD-08). The wrapper turns it into a result and an event, like its own checks.
- **`GroupContext` gives the action the group and role from the database.** The form says which group it's for, but that's only a claim. After the membership check, `context.group.id` is the group the user is really in. Later actions must use it in every query, never an id from the form. That's what stops a member of one group from reaching into another (an IDOR bug).
- **`NOT_MEMBER`'s message matches the not-found page.** A group you're not in and a group that doesn't exist get the same answer, just as in LD-03.

### Part 2: how a call ends

```ts title="src/lib/actions.ts (part 2 of 4)"
// The audit event a call will write, filled in as the call goes along.
type Draft = {
  actor: string | null;
  group: string | null;
  target: Target | null;
};

// How a call ended: the outcome for the audit event, and what the caller
// will be told.
type Ending<Data> =
  | { outcome: "success"; data: Data }
  | {
      outcome: Exclude<Outcome, "success">;
      code: string;
      message: string;
      fieldErrors?: Partial<Record<string, string[]>>;
    };

function deny(code: "NOT_SIGNED_IN" | "NOT_MEMBER" | "ROLE_NOT_ALLOWED"): Ending<never> {
  return { outcome: "denied", code, message: MESSAGES[code] };
}

function invalid(error: z.ZodError): Ending<never> {
  return {
    outcome: "rejected",
    code: "INVALID_INPUT",
    message: MESSAGES.INVALID_INPUT,
    fieldErrors: z.flattenError(error).fieldErrors,
  };
}
```

**Why**

- **`Draft` is the audit event, filled in as the call goes along.** Each check adds what it learns: the actor once the session is read, the group once the form's id has been read. Whatever has been learned when the call ends goes into the event, so a call that stops halfway still records how far it got.
- **`Ending` is the outcome plus what the caller will be told.** `perform()` in part 4 turns it into the event and the `ActionResult`.
- **`z.flattenError()` turns Zod's errors into one list of messages per field,** such as `{ name: ["Name is required"] }`. Older tutorials call `error.flatten()` instead, which Zod 4 has deprecated.

### Part 3: the two kinds of action

```ts title="src/lib/actions.ts (part 3 of 4)"
// An action for something inside a group. The form must send the group's id
// in a field named groupId. Only members with one of `roles` get to run it.
export function groupAction<Input, Data>(config: {
  name: string;
  roles: readonly Role[];
  schema: z.ZodType<Input>;
  run: (input: Input, context: GroupContext) => Promise<Data>;
}) {
  return async (_previous: ActionResult<Data> | null, formData: FormData) =>
    perform(config.name, formData, async (event) => {
      // The id comes from the form, so it's only a claim until the membership
      // check below. It goes in the audit event either way, if it's valid.
      const groupId = formData.get("groupId");
      if (typeof groupId === "string" && mongoose.isObjectIdOrHexString(groupId)) {
        event.group = groupId;
      }

      const user = await getSessionUser();
      if (!user) return deny("NOT_SIGNED_IN");
      event.actor = user.id;

      // The same check the group pages use, through requireMembership().
      const membership =
        typeof groupId === "string" ? await findMembership(user.id, groupId) : null;
      if (!membership) return deny("NOT_MEMBER");
      if (!config.roles.includes(membership.role)) return deny("ROLE_NOT_ALLOWED");

      // Only now look at the rest of the input, so someone outside the group
      // learns nothing from the validation messages.
      const parsed = config.schema.safeParse(Object.fromEntries(formData));
      if (!parsed.success) return invalid(parsed.error);

      const data = await config.run(parsed.data, {
        user,
        group: membership.group,
        role: membership.role,
        setTarget: (type, id) => {
          event.target = { type, id };
        },
      });
      return { outcome: "success", data };
    });
}

// An action any signed-in user may run, outside any group.
export function userAction<Input, Data>(config: {
  name: string;
  schema: z.ZodType<Input>;
  run: (input: Input, context: UserContext) => Promise<Data>;
}) {
  return async (_previous: ActionResult<Data> | null, formData: FormData) =>
    perform(config.name, formData, async (event) => {
      const user = await getSessionUser();
      if (!user) return deny("NOT_SIGNED_IN");
      event.actor = user.id;

      const parsed = config.schema.safeParse(Object.fromEntries(formData));
      if (!parsed.success) return invalid(parsed.error);

      const data = await config.run(parsed.data, {
        user,
        setTarget: (type, id) => {
          event.target = { type, id };
        },
        setGroup: (id) => {
          event.group = id;
        },
      });
      return { outcome: "success", data };
    });
}
```

**Why**

- **The checks always run in this order: session, membership, role, input.** Each one needs the one before it. The input comes last on purpose: if it came first, someone outside the group could send forms and learn the group's validation rules from the messages. The test "checks membership before input" catches that order going wrong.
- **The group id comes from a form field named `groupId`.** Later forms send it in a hidden input. Anyone can change a hidden input, so the wrapper treats the id as a claim and checks it against the memberships.
- **`findMembership()` is the function `requireMembership()` calls for pages.** That's how this meets the ticket's "pages and actions can't disagree about who's a member". It already gives `null` for an id that isn't valid, so a made-up or malformed id is simply `NOT_MEMBER`, with no `CastError`.
- **The group goes into the event even when the call is denied,** as long as it's a valid id. When LD-10 shows an owner their group's log, attempts by outsiders show up there too.
- **`Object.fromEntries(formData)` includes some extra fields from Next.js,** with names starting with `$ACTION_`. `z.object()` drops fields its schema doesn't list, so they never reach your action.
- **Only `userAction` has `setGroup()`.** A group action's event always belongs to the group that was checked, so its code can't file the event anywhere else. A user action, like creating a group, can say which group the event belongs to once it exists.
- **The functions these return are `async (previousState, formData) => …`,** the shape `useActionState` expects. That's why a form can use them directly.
- **Whatever `run` returns is sent to the browser,** as the result's `data`. Return only what the page needs, such as an id. Never return a whole document: a user document, for example, has fields the browser must never see. `createGroup` in step 4 returns just the new group's id.

### Part 4: running a call and recording it

```ts title="src/lib/actions.ts (part 4 of 4)"
// Runs the checks and the action, records the one audit event and turns the
// ending into the caller's result. Nothing thrown gets past it.
async function perform<Data>(
  name: string,
  formData: FormData,
  steps: (event: Draft) => Promise<Ending<Data>>,
): Promise<ActionResult<Data>> {
  const event: Draft = { actor: null, group: null, target: null };

  let ending: Ending<Data>;
  try {
    await dbConnect();
    ending = await steps(event);
  } catch (error) {
    if (error instanceof Refused) {
      ending = { outcome: error.outcome, code: error.code, message: error.message };
    } else {
      // Something unexpected. The details go to the server's log for us, and
      // the user gets a message that gives nothing away.
      console.error(`Action ${name} failed:`, error);
      ending = { outcome: "error", code: "INTERNAL_ERROR", message: MESSAGES.INTERNAL_ERROR };
    }
  }

  await record(name, event, ending);

  if (ending.outcome === "success") {
    return { ok: true, data: ending.data };
  }
  return {
    ok: false,
    code: ending.code,
    message: ending.message,
    fieldErrors: ending.fieldErrors,
    values: textFields(formData),
  };
}

// Writes the call's audit event. If that fails, the result doesn't change:
// a successful action has already made its change, so reporting an error
// now would be untrue, and the user's retry would make the change twice.
// The failure goes to the server's log instead.
async function record<Data>(name: string, event: Draft, ending: Ending<Data>) {
  const reason = ending.outcome === "success" ? null : ending.code;
  try {
    await AuditEvent.create({ ...event, action: name, outcome: ending.outcome, reason });
  } catch (error) {
    console.error(`Couldn't write the audit event for ${name} (${ending.outcome}):`, error);
  }
}

// The text fields the form sent, minus the ones Next.js adds for itself,
// whose names start with "$ACTION_".
function textFields(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [field, value] of formData) {
    if (typeof value === "string" && !field.startsWith("$ACTION_")) {
      values[field] = value;
    }
  }
  return values;
}
```

**Why**

- **One `try` covers everything, including connecting to the database and the membership lookup.** If any of it throws, the call ends as `error` and the action doesn't run. This is what "fail closed" means: when the check itself fails, the answer is no, not "let them through". The test "fails closed when the membership check itself fails" forces the lookup to throw to prove it.
- **An unexpected error is logged on the server with `console.error`, and the user gets only `Something went wrong. Try again.`** The ticket says no stack trace, database message or internal detail may reach the client. Your terminal still shows the details, which is where you need them. This is the one place in the app that logs on purpose. The epic's "no `console.log`" rule is about leftover debugging.
- **`record()` runs exactly once, after the call has ended, whatever happened.** No early `return` can skip it, because every path, `return` and `throw` alike, goes through the end of `perform()`.
- **The event never contains the input.** It's built only from the draft, the action's name, the outcome and the code. The test "never puts what the user typed in the audit event" checks the raw document.
- **A failed audit write doesn't change the result.** The ticket asks you to decide this and explain it in the PR. Here's the reasoning. When the action succeeded, its change is already saved. Telling the user it failed would be untrue, and they would try again and make the change twice. Undoing the change would need a transaction, and transactions need a replica set, which your local MongoDB doesn't have (the same reason as in LD-03). Writing the event first and updating it afterwards would break append-only. So the failure is logged loudly on the server, and the result stands. For a call that was denied, rejected or failed, nothing changed, so the result stands for those too.
- **Never call `redirect()` or `notFound()` inside an action's `run`.** Both work by throwing, so the wrapper would catch them as unexpected errors. Redirect after the wrapper returns, as `createGroup` does in step 4. For a record that isn't there, throw `Refused` with a code of your own.
- **`textFields()` leaves out files and Next.js's own `$ACTION_` fields,** so `values` holds only what the user typed.

**Check.**

```bash
pnpm test src/lib/actions
pnpm typecheck
```

You should see `Tests: 20 passed`, and the type check passes with no errors. It passes now because every file the tests import exists.

**Commit.**

```bash
git add src/lib/actions.ts
git commit -m "feat(actions): add the server-action wrapper with role checks and audit events (LD-04)"
```

## Step 4: Creating a group through the wrapper

Replace all of `src/app/groups/actions.ts` with:

```ts title="src/app/groups/actions.ts"
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { type ActionResult, userAction } from "@/lib/actions";
import { Group } from "@/models/Group";
import { Membership } from "@/models/Membership";

const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(60, "Name is too long"),
});

// Any signed-in user may create a group, and there's no group to be a member
// of until it exists, so this is a userAction rather than a groupAction.
const create = userAction({
  name: "group.create",
  schema: createGroupSchema,
  run: async ({ name }, { user, setGroup, setTarget }) => {
    const group = await Group.create({ name });
    try {
      await Membership.create({ user: user.id, group: group._id, role: "owner" });
    } catch (error) {
      // A group with no members can never be opened, so remove it again
      // rather than leave it behind, then let the error through.
      await Group.findByIdAndDelete(group._id);
      throw error;
    }

    // File the audit event under the new group, so it's the first entry in
    // the group's own log.
    const groupId = group._id.toString();
    setGroup(groupId);
    setTarget("group", groupId);
    return { groupId };
  },
});

export type CreateGroupState = ActionResult<{ groupId: string }> | null;

// The create-group form's action. On success it opens the new group's page.
// redirect() works by throwing, so it happens here, after the wrapper has
// written the audit event, and never inside run().
export async function createGroup(
  previous: CreateGroupState,
  formData: FormData,
): Promise<CreateGroupState> {
  const result = await create(previous, formData);
  if (result.ok) redirect(`/groups/${result.data.groupId}`);
  return result;
}
```

Then replace all of `src/app/groups/CreateGroupForm.tsx` with:

```tsx title="src/app/groups/CreateGroupForm.tsx"
"use client";

import { useActionState } from "react";
import Field from "@/components/Field";
import { createGroup } from "./actions";

export function CreateGroupForm() {
  const [state, formAction, pending] = useActionState(createGroup, null);
  // createGroup only comes back when something went wrong. When it works,
  // it opens the new group's page instead.
  const failure = state?.ok === false ? state : null;

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <Field
        name="name"
        label="Group name"
        defaultValue={failure?.values.name}
        error={failure?.fieldErrors?.name?.[0]}
      />
      {failure && !failure.fieldErrors && (
        <p role="alert" className="text-sm text-red-600">
          {failure.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded bg-blue-600 px-4 py-2 font-medium text-white disabled:opacity-50"
      >
        {pending ? "Creating…" : "Create group"}
      </button>
    </form>
  );
}
```

**Why**

- **It's a `userAction`, not a `groupAction`.** The ticket asks you to decide how the wrapper handles an action that has no group until it runs, and to explain it in the PR. Here's the choice. Any signed-in user may create a group, and there's no group to check membership of yet, so the only check that applies is the session. Rather than a `groupAction` with a special case for "no group", there's a second, smaller wrapper with no membership check. Its calls still get validation, a result and exactly one audit event.
- **`setGroup()` files the event under the new group.** When LD-10 shows an owner their group's log, "group created" is the first entry. `setTarget()` records the group as the thing created. If the name is invalid, there's no group yet, so the event's group stays empty.
- **The clean-up from LD-03 stays inside `run`.** If the owner membership can't be saved, the group is deleted and the error is thrown again. The wrapper turns it into an `INTERNAL_ERROR` result and an `error` event. The user sees `Something went wrong. Try again.`, not the database's message.
- **`redirect()` comes after the wrapper, in `createGroup`.** By then the wrapper has written the audit event. Inside `run`, the redirect would be caught as an error.
- **`create` isn't exported.** A `"use server"` file's exports are the actions a browser can call. Keeping `create` private makes `createGroup` the only way in. `export type CreateGroupState` is allowed because types disappear when the code is compiled.
- **The form shows a field's error under the field, and any other failure as one message.** `failure.fieldErrors` exists only for invalid input. Every other failure, such as being signed out or an unexpected error, has just a message. `role="alert"` makes a screen reader read it out when it appears.
- **`defaultValue={failure?.values.name}` keeps what was typed after an error.** It works the same way as `state?.name` did in LD-03.

**Check.** Run the create-group tests, then everything:

```bash
pnpm test src/app/groups
pnpm test
pnpm typecheck
```

You should see `Tests: 11 passed`, then `Test Suites: 13 passed` and `Tests: 136 passed`, and the type check passes.

Then, with `pnpm dev` running, try it in the browser:

1. Open <http://localhost:3000/groups> and press **Create group** with the name empty. "Name is required" appears under the field, and no other message.
2. Enter a name over 60 characters. "Name is too long" appears, and what you typed is still in the field.
3. Enter `  Climbing club  `. You land on the new group's page, showing "Climbing club" and "Your role: owner".
4. Look at the audit events. Run `mongosh` with the `MONGODB_URI` from your `.env.local`, then:

   ```js
   db.auditevents.find().sort({ at: -1 }).limit(3)
   ```

   The newest event is `group.create` with outcome `success` and reason `null`. Its `group` and `target.id` are both the id in your browser's address bar, and its `actor` is your user's id. The two before it are `rejected` with reason `INVALID_INPUT` and no group. None of them contains the names you typed.
5. Open a few group pages, then run the same query again. Nothing new: only actions write audit events, not pages.

**Commit.**

```bash
git add src/app/groups/actions.ts src/app/groups/CreateGroupForm.tsx
git commit -m "feat(groups): create groups through the action wrapper (LD-04)"
```

## Step 5: Final checks and the pull request

Run all four checks. They must all pass:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Then go through the **Definition of done** in the [epic](../tickets/LD-00-epic.md). In particular:

- No `console.log`, commented-out code or stray TODOs. The two `console.error` calls in `src/lib/actions.ts` are deliberate.
- `git status` shows nothing left over.

Push the branch and open the PR against `develop`:

```bash
gh auth status    # the active account must be your personal one, not your work one
git push -u origin LD-04-action-wrapper-audit
gh pr create --base develop --title "LD-04: Server-action wrapper with role checks and audit events"
```

Fill in the PR template from the epic. These are the decisions in this ticket that a reviewer will want to see under **Decisions and open questions**:

- **Create-group has no group until it runs,** so it uses `userAction`, a second wrapper with no membership check, and files its event under the new group. The ticket asks for this explanation.
- **A failed audit write doesn't change the result.** It's logged with `console.error`. The ticket asks for this too, so give the reasoning from step 3, part 4.
- **The checks run in the order session, membership, role, input,** so an outsider learns nothing from validation messages.
- **Pages and actions share `findMembership()`.** `requireMembership()` from LD-03 is the helper for server components, and a test checks that pages and actions agree about every user.
- **Audit events never contain input,** and the model refuses changes and deletes through Mongoose. That doesn't stop someone with direct database access.
- **Unexpected errors reach the user as one generic message.** The details go to the server's log.
- **The tests mock the session, plus a few single calls that are forced to fail:** the audit write, the membership lookup and the owner membership. Everything else, the database included, is real.
- **Open question: a form sent after the session has ended never reaches the wrapper.**
  - The proxy from LD-02 answers it with a redirect to `/signin`, which a server action's request can't follow.
  - Nothing happens on screen, the browser console shows `An unexpected response was received from the server.`, and no audit event is written.
  - The wrapper's `NOT_SIGNED_IN` result is a second line of defence that only runs if a request gets past the proxy.
  - One option is to let server action requests, which carry a `Next-Action` header, through the proxy, so the wrapper answers and records them. That would make the wrapper the only check for those requests, so ask your reviewer before changing it.

In **AI use**, say three things:

- you followed this guide, which Claude wrote
- Claude wrote the tests
- both are logged in `docs/ai-log.md`

Then tell me the PR is ready, and I'll review it.

## When something goes wrong

| What you see | Where to look |
|---|---|
| `Cannot find module './AuditEvent'` (or `'./actions'`, `'../../models/AuditEvent'`) in the tests | The file for that step is missing or misnamed. File names are case-sensitive: `AuditEvent.ts`, `actions.ts` |
| `Cast to string failed for value "{ type: 'equipment', id: … }" (type Object) at path "target"` | Step 1: `target` must use `targetSchema`, not an inline `{ type: String, … }` |
| `No overload matches this call` on `auditEventSchema.pre(…)` | Step 1: put the list of calls straight into `pre()`, not in an `as const` constant |
| ``OverwriteModelError: Cannot overwrite `AuditEvent` model once compiled`` | Step 1: the last lines of the model file |
| `TypeError: (0 , _session.getSessionUser) is not a function`, or `declares 'getSessionUser' locally, but it is not exported` | Step 2: `export` in front of `getSessionUser` |
| `Only async functions are allowed to be exported in a "use server" file.` from `pnpm build` | Step 3: `src/lib/actions.ts` must not start with `"use server"` |
| A wrapper test finds two audit events, or none | Step 3, part 4: `record()` is called once, at the end of `perform()`, and nowhere else |
| `Property 'error' does not exist on type 'ActionResult<{ groupId: string; }>'` | Step 4: the form reads `failure`, not `state.error` |
| Creating a group shows "Something went wrong. Try again.", and the terminal shows `Action group.create failed: Error: NEXT_REDIRECT` | Step 4: `redirect()` is inside `run`. It belongs in `createGroup`, after the wrapper |
| `pnpm typecheck` fails in a test file before step 3 | Nothing's wrong: it passes once every file the tests import exists |

## If you look at other tutorials

- Many tutorials check the session at the top of each server action by hand. That works until one action forgets. Here the wrapper does it, and an action can't skip it.
- Libraries such as next-safe-action do much the same as this wrapper. Writing your own means you can see, and test, every step.
- Some tutorials throw an error from an action to show the user a message. Next.js's own docs say to return expected errors instead. In production, an error thrown on the server reaches the browser only as a generic message with an id, so the user would never see yours.
- Older tutorials call `error.flatten()` on a Zod error. Zod 4 has deprecated that method. The function `z.flattenError(error)` gives the same one-list-per-field shape.
- Older Mongoose tutorials write hooks as `function (next) { …; next(); }`. Mongoose 9 doesn't pass `next` to `pre` hooks: to stop the call, throw, as the hooks in step 1 do.
