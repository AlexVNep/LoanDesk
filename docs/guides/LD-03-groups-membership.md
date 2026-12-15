# LD-03 guide: groups and membership

This guide takes you through [LD-03](../tickets/LD-03-groups-membership.md) one step at a time. By the end, a signed-in user can create a group, see every group they belong to with their role in each, and open a group's home page. Anyone who isn't in a group gets the same "not found" page as for a group that doesn't exist.

This is the first vertical slice: form → server action → validation → database → page. Every later ticket copies this pattern, so the **Why** sections matter more than usual.

## How to use this guide

- Do the steps in order. Each one builds on the one before.
- Type the code rather than pasting it. It's slower, but you notice the details, and the details are what the review looks at.
- Read the **Why** under each piece of code before you move on. In your PR you should be able to explain every line in your own words.
- Each step ends with a **Check**. Don't start the next step until it passes. If it doesn't, compare your files with the guide line by line, then look at [When something goes wrong](#when-something-goes-wrong). If you're still stuck, send me the command you ran and its full output.
- Each step ends with a **Commit**, so your history shows the work in small pieces.

The tests are already written. You make them pass, one step at a time.

## How the pieces fit together

1. A **Group** is just a name. A **Membership** links one user to one group, with a role: `owner`, `member` or `viewer`. Who belongs to a group is stored only in memberships.
2. On `/groups`, the create form sends the name to a **server action**, `createGroup`. It gets the user from the session, checks the name, creates the group and an `owner` membership for that user, then opens the new group's page.
3. The **My groups** list on `/groups` comes from `listGroupsFor(userId)`: the user's memberships, each with its group's name.
4. Every page under `/groups/[groupId]` starts with **`requireMembership(groupId)`**. It looks for a membership for *this user in this group*. If there isn't one, the page is not found, whether or not the group exists.

The last point is the epic's tenancy rule. To someone outside a group, the group doesn't exist. Every later ticket's pages sit under `/groups/[groupId]` and rely on it.

## What you'll build

| Step | Files | What they do |
|---|---|---|
| 1 | `src/models/Group.ts` | The Group model |
| 2 | `src/models/Membership.ts` | The Membership model: one per user per group |
| 3 | `src/lib/groups.ts` | `listGroupsFor`, `findMembership` and `requireMembership` |
| 4 | `src/app/groups/actions.ts` | `createGroup`, the create-group server action |
| 5 | `src/app/groups/[groupId]/page.tsx`, `src/app/groups/[groupId]/not-found.tsx` | The group home page and its not-found page |
| 6 | `src/app/groups/CreateGroupForm.tsx`, `src/app/groups/page.tsx` | The create form and the My groups list |
| 7 | | Final checks and the pull request |

## Step 0: Get ready

I created the branch for you from `develop`, after your LD-02 PR was merged. It has one commit so far: your AI log row for the LD-02 PR description. Make sure you're on it:

```bash
git switch LD-03-groups-membership
git status
```

`git status` shows the new test files and docs, and nothing else:

- **`src/models/Group.test.ts`** and **`src/models/Membership.test.ts`** test the two models against a real database.
- **`src/lib/groups.test.ts`** tests listing a user's groups and the membership check every group page relies on.
- **`src/app/groups/actions.test.ts`** tests the create-group action, including a signed-out call and invalid names.
- **`test/session.ts`** lets a test choose who is signed in. Outside a real request, NextAuth's `getServerSession()` has no cookie to read, so the test files replace that one function with a mock. Everything else, the database included, is real.
- **`test/navigation.ts`** has `outcomeOf()`. Next.js's `redirect()` and `notFound()` don't return: they throw a special error, and Next.js acts on it. `outcomeOf()` turns that error back into `{ redirect: "/signin" }` or `{ notFound: true }`, so a test can check which one happened.

Commit the tests first, so your history shows them before the code. Then commit this guide and the other docs:

```bash
git add src/models/Group.test.ts src/models/Membership.test.ts src/lib/groups.test.ts \
  src/app/groups/actions.test.ts test/session.ts test/navigation.ts
git commit -m "test(groups): add failing tests for groups, memberships and creating a group (LD-03)"

git add docs
git commit -m "docs: add the LD-03 guide (LD-03)"
```

**Check.** Run the tests:

```bash
pnpm test
```

You should see `Test Suites: 4 failed, 7 passed` and `Tests: 68 passed`. The four new test files fail with `Cannot find module`, because the files they test don't exist yet. A file that can't load runs none of its tests, so only the 68 LD-01 and LD-02 tests are counted.

Don't run `pnpm typecheck` until step 4. It fails until every file the tests import exists.

## Step 1: The Group model

Create `src/models/Group.ts`:

```ts title="src/models/Group.ts"
import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const groupSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
  },
  { timestamps: true },
);

export type GroupFields = InferSchemaType<typeof groupSchema>;

// Reuse the model if it already exists, as in User.ts.
export const Group: Model<GroupFields> =
  (mongoose.models.Group as Model<GroupFields> | undefined) ??
  mongoose.model<GroupFields>("Group", groupSchema);
```

**Why**

- **It has the same shape as `User.ts`.** Every model in this project is built this way. The last lines stop Next.js from defining the model twice when it reloads the file.
- **`trim`, `required` and `maxlength: 60` repeat the ticket's rule for names.** The server action checks the name too (step 4), and that's where the user's error messages come from. The model is the last line of defence, in case some later code forgets to check.
- **There's no list of members on the group.** A user can be in many groups and a group can have many users. Keeping that in a separate collection, one document per user per group, lets the database refuse duplicates (step 2) and find a user's groups quickly. An array of member ids on the group can do neither.

**Check.**

```bash
pnpm test src/models/Group
```

You should see `Tests: 4 passed`.

**Commit.**

```bash
git add src/models/Group.ts
git commit -m "feat(groups): add the Group model (LD-03)"
```

## Step 2: The Membership model

Create `src/models/Membership.ts`:

```ts title="src/models/Membership.ts"
import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

export const ROLES = ["owner", "member", "viewer"] as const;
export type Role = (typeof ROLES)[number];

const membershipSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    group: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    role: { type: String, enum: ROLES, required: true },
  },
  { timestamps: true },
);

// One membership per user per group. MongoDB enforces it, so a bug or two
// requests at once can't create a second. The index also makes "which groups
// is this user in?" fast, because it starts with the user.
membershipSchema.index({ user: 1, group: 1 }, { unique: true });

export type MembershipFields = InferSchemaType<typeof membershipSchema>;

export const Membership: Model<MembershipFields> =
  (mongoose.models.Membership as Model<MembershipFields> | undefined) ??
  mongoose.model<MembershipFields>("Membership", membershipSchema);
```

**Why**

- **`ROLES` is the only list of roles.** The schema uses it to reject any other value, and `Role` turns it into a TypeScript type, `"owner" | "member" | "viewer"`. Add a role in one place and both follow. `as const` is what makes TypeScript keep the three exact words instead of just `string`.
- **`ref` names the model each id points to.** Step 3 uses it to fetch the group's name along with the membership.
- **The unique index is how "the database enforces this" in the ticket is met.** You might think of checking in code first: look for a membership, and create one if there isn't one. That leaves a gap between the two calls. Two requests at the same moment can both find nothing, and both create one. With a unique index on `user` and `group` together, MongoDB itself refuses the second write, with error code `11000`. The test "keeps one membership when two … are saved at once" sends two at the same moment to prove it. Sign-up's unique email in LD-02 worked the same way.
- **The index starts with `user`.** MongoDB can use an index for a query on its first field alone, so "every membership of this user" (the My groups list) is fast too. A later ticket that lists a group's members will need an index starting with `group`, and can add it then.
- **You don't create the index by hand.** Mongoose builds it the first time the model is used. The tests call `Membership.init()` to wait for it before they test duplicates.

**Check.**

```bash
pnpm test src/models/Membership
```

You should see `Tests: 11 passed`.

**Commit.**

```bash
git add src/models/Membership.ts
git commit -m "feat(groups): add the Membership model (LD-03)"
```

## Step 3: Finding a user's groups

Create `src/lib/groups.ts`:

```ts title="src/lib/groups.ts"
import mongoose, { type Types } from "mongoose";
import { notFound } from "next/navigation";
import dbConnect from "@/lib/mongodb";
import { getCurrentUser } from "@/lib/session";
import { Group } from "@/models/Group";
import { Membership, type Role } from "@/models/Membership";

// What populate() puts in a membership's `group` field: the group's id and
// name, or null if the group no longer exists.
type PopulatedGroup = { group: { _id: Types.ObjectId; name: string } | null };

export type MyGroup = { id: string; name: string; role: Role };

export type GroupMembership = {
  group: { id: string; name: string };
  role: Role;
};

// Every group the user belongs to, with their role in each, sorted by name.
export async function listGroupsFor(userId: string): Promise<MyGroup[]> {
  await dbConnect();
  const memberships = await Membership.find({ user: userId })
    .populate<PopulatedGroup>({ path: "group", select: "name", model: Group })
    .lean();

  return memberships
    .flatMap(({ group, role }) =>
      group ? [{ id: group._id.toString(), name: group.name, role }] : [],
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}

// The user's membership of one group, or null if they aren't in it. A group
// that doesn't exist, or an id that isn't valid, also gives null.
export async function findMembership(
  userId: string,
  groupId: string,
): Promise<GroupMembership | null> {
  // The id comes from the URL, so it can be anything. Mongoose would throw
  // on one that isn't an ObjectId, so treat that as "no such group".
  if (!mongoose.isObjectIdOrHexString(groupId)) return null;

  await dbConnect();
  const membership = await Membership.findOne({ user: userId, group: groupId })
    .populate<PopulatedGroup>({ path: "group", select: "name", model: Group })
    .lean();
  if (!membership?.group) return null;

  return {
    group: { id: membership.group._id.toString(), name: membership.group.name },
    role: membership.role,
  };
}

// The first thing every page under /groups/[groupId] does. Sends signed-out
// visitors to sign in. Gives not-found both for a group that doesn't exist
// and for one the user isn't in, so nobody can find out which groups exist.
export async function requireMembership(
  groupId: string,
): Promise<GroupMembership> {
  const user = await getCurrentUser();
  const membership = await findMembership(user.id, groupId);
  if (!membership) notFound();
  return membership;
}
```

**Why**

This file holds the most important rule in the ticket, so take your time with it.

- **Every query includes the user.** `findMembership` asks "is there a membership for *this user* in *this group*?" Suppose it asked only "does this group exist?", or looked the group up by its id alone. Then anyone who knew or guessed a group's id could open it. This is the most common security bug in apps shared by many groups, and it's called an IDOR (insecure direct object reference). The test "is not found for a group the user isn't in" fails if the `user` filter is missing.
- **The user comes from the session, never from the request.** `requireMembership` takes only the group id, and gets the user itself with `getCurrentUser()`. A page can't pass in the wrong user by mistake, and a visitor can't pass in someone else's.
- **Not a member and no such group look the same.** If a non-member got a "forbidden" page instead, they'd learn that the id belongs to a real group. The epic's tenancy rule says the group must look as if it doesn't exist.
- **It fails closed.** Every doubtful case gives `null`, so the page is not found:
  - there's no membership
  - the id isn't valid
  - the membership's group no longer exists (populate gives `null`)

  A database error isn't caught. It throws, so the user sees an error page and never the group. Nothing in here can end up granting access by accident.
- **`isObjectIdOrHexString` checks the id first.** The id comes straight from the URL, so it can be anything, such as `/groups/hello`. Mongoose throws a `CastError` for an id that isn't an ObjectId, and the user would get an error page instead of the not-found page.
- **`populate()` fetches the group's name** along with each membership, in place of the group's id. `select: "name"` fetches only the name. `model: Group` tells Mongoose which model to use, so it works whichever files happen to have been loaded first.
- **Only plain values come out:** ids as strings, the name and the role. `lean()` returns plain objects rather than Mongoose documents, and the `return` statements copy out just the three fields. Later, these values are shown on pages and may be passed to components in the browser. Passing whole database documents around is how private fields leak.
- **`notFound()` works by throwing,** like `redirect()`. TypeScript knows it never returns, so after the `if`, it knows `membership` isn't `null`.
- **The list is sorted in code.** A user is in a handful of groups, so that's simpler than asking MongoDB to sort by a field of another collection. `localeCompare` sorts the way people expect, so "book club" sits next to "Book club".

**Check.**

```bash
pnpm test src/lib/groups
```

You should see `Tests: 10 passed`.

**Commit.**

```bash
git add src/lib/groups.ts
git commit -m "feat(groups): look up a user's groups and memberships (LD-03)"
```

## Step 4: The create-group action

Create `src/app/groups/actions.ts`:

```ts title="src/app/groups/actions.ts"
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import dbConnect from "@/lib/mongodb";
import { getCurrentUser } from "@/lib/session";
import { Group } from "@/models/Group";
import { Membership } from "@/models/Membership";

// What the form gets back when the name is wrong: the message to show, and
// the name as it was typed so the form can keep it. On success there's
// nothing to return, because the action redirects.
export type CreateGroupState = { error: string; name: string } | null;

const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name for the group.")
    .max(60, "Use 60 characters or fewer."),
});

export async function createGroup(
  _previous: CreateGroupState,
  formData: FormData,
): Promise<CreateGroupState> {
  // 1. Who is asking, from the session. A signed-out caller is sent to sign
  //    in, and nothing below runs.
  const user = await getCurrentUser();

  // 2. Check the input on the server.
  const typed = formData.get("name");
  const parsed = createGroupSchema.safeParse({ name: typed ?? "" });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0].message,
      name: typeof typed === "string" ? typed : "",
    };
  }

  // 3. Create the group, then make the creator its owner.
  await dbConnect();
  const group = await Group.create({ name: parsed.data.name });
  try {
    await Membership.create({ user: user.id, group: group._id, role: "owner" });
  } catch (error) {
    // A group with no members can never be opened, so remove it again
    // rather than leave it behind, then let the error through.
    await Group.deleteOne({ _id: group._id });
    throw error;
  }

  // 4. Open the new group. redirect() works by throwing, so it must stay
  //    outside the try block above.
  redirect(`/groups/${group._id.toString()}`);
}
```

**Why**

- **The order is: who's asking, then is the input valid, then write.** A signed-out call stops at the first line, before anything is read or written. LD-04 moves this into a shared wrapper that every action uses, in the same order. Its acceptance criteria name this same signed-out case.
- **The action checks the session itself, even though the proxy already does.** A server action is a public endpoint: anyone can send a request to it, with any data, without using your form. So each action checks for itself who is asking. The test "sends a signed-out caller to sign in, and creates nothing" proves it does.
- **The owner is the user from the session.** The form sends only the name. Never take a user id or a role from the form, or anyone could create a group in someone else's name, or make themselves owner of anything.
- **Validation works as in `signUp`.** The errors are returned, not thrown, and the name comes back exactly as typed so the form can show it again. There's only one field, so the state holds a single `error` rather than an error per field.
- **Two writes, and a clean-up if the second fails.** Creating the group and its owner membership are two separate writes. If the membership can't be saved, the group would be left with no members, and nobody could ever open it. So the `catch` deletes the group again and lets the error through. MongoDB transactions can make two writes all-or-nothing, but they need a replica set, which neither your local MongoDB nor the test database is. The test "removes the group again if the owner membership can't be saved" makes the membership write fail on purpose to check this.
- **`redirect()` stays outside the `try`.** It works by throwing a special error. Inside the `try`, the `catch` would catch it, delete the group you just made and pass the redirect on, so you'd land on "Group not found". Remember this for every action that redirects.
- **Two groups can have the same name.** A group is identified by its id, not its name.

**Check.**

```bash
pnpm test src/app/groups
```

You should see `Tests: 10 passed`. Every file the tests import now exists, so run the whole suite and the type check:

```bash
pnpm test
pnpm typecheck
```

You should see `Tests: 103 passed`, and the type check should report no errors.

**Commit.**

```bash
git add src/app/groups/actions.ts
git commit -m "feat(groups): add the create-group action (LD-03)"
```

## Step 5: The group page

The folder name really is `[groupId]`, with the square brackets: they make it a *dynamic* route that matches any id. In a terminal, put quotes around it:

```bash
mkdir -p "src/app/groups/[groupId]"
```

Create `src/app/groups/[groupId]/page.tsx`:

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
    </>
  );
}
```

And create `src/app/groups/[groupId]/not-found.tsx`:

```tsx title="src/app/groups/[groupId]/not-found.tsx"
import Link from "next/link";

// Shown for a group that doesn't exist and for one you're not in. The words
// are the same for both, so the page doesn't reveal which it was.
export default function GroupNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <h1 className="text-2xl font-bold">Group not found</h1>
      <p>This group doesn&apos;t exist, or you&apos;re not a member of it.</p>
      <Link href="/groups" className="self-start text-blue-600 underline">
        Back to my groups
      </Link>
    </main>
  );
}
```

**Why**

- **`requireMembership` comes before anything about the group is shown.** Every page you add under `/groups/[groupId]` in later tickets must start the same way.
- **`params` is a promise.** Since Next.js 15, a page gets its URL parameters as a promise, and you `await` it to read `groupId`. `PageProps<"/groups/[groupId]">` is a type that `next typegen` writes for each route, so TypeScript knows `groupId` is there.
- **Both the id and the session are request data, so they're read inside `<Suspense>`.** This is the Cache Components rule from LD-02 step 9. The page passes the `params` promise down unopened, and `GroupHome` awaits it inside the boundary. If the page awaited it itself, outside `<Suspense>`, `pnpm dev` would print "Next.js encountered uncached data during prerendering", and `pnpm build` would fail.
- **`not-found.tsx` is this folder's not-found page.** Next.js shows it whenever `notFound()` runs anywhere in this route. It gives you a way back to your groups, and its message is the same for both cases.
- **The not-found page answers with status 200, not 404.** Because the check runs inside `<Suspense>`, Next.js has already started sending the page by the time `notFound()` runs. The status can't change once sending has started, so it stays 200, and Next.js adds a `noindex` tag so search engines skip the page. A group you're not in and a made-up id get exactly the same response, status included, so nothing is revealed. A real 404 would need the check to run before the response starts, in the proxy. That's more than this ticket needs: mention it in your PR as a decision.

**Check.** Start the app:

```bash
pnpm dev
```

Sign in, then open both of these:

- <http://localhost:3000/groups/not-a-real-id>
- <http://localhost:3000/groups/000000000000000000000000>

Both show "Group not found" with a link back to your groups. You can't open a real group yet, because nothing creates one until step 6. Stop the server with Ctrl+C.

**Commit.**

```bash
git add "src/app/groups/[groupId]"
git commit -m "feat(groups): add the group home page (LD-03)"
```

## Step 6: The create form and My groups

Create `src/app/groups/CreateGroupForm.tsx`:

```tsx title="src/app/groups/CreateGroupForm.tsx"
"use client";

import { useActionState } from "react";
import Field from "@/components/Field";
import { createGroup } from "./actions";

export function CreateGroupForm() {
  const [state, formAction, pending] = useActionState(createGroup, null);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <Field
        name="name"
        label="Group name"
        defaultValue={state?.name}
        error={state?.error}
      />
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

Then replace the contents of `src/app/groups/page.tsx` with:

```tsx title="src/app/groups/page.tsx"
import Link from "next/link";
import { Suspense } from "react";
import { SignOutButton } from "@/components/SignOutButton";
import { listGroupsFor } from "@/lib/groups";
import { getCurrentUser } from "@/lib/session";
import { CreateGroupForm } from "./CreateGroupForm";

export default function GroupsPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <h1 className="text-2xl font-bold">My groups</h1>
      <Suspense fallback={<p>Loading your groups…</p>}>
        <MyGroups />
      </Suspense>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-bold">Create a group</h2>
        <CreateGroupForm />
      </section>
      <SignOutButton />
    </main>
  );
}

// Reads the session, so it can only run when a request comes in. The
// <Suspense> boundary above lets the rest of the page be built ahead of time.
async function MyGroups() {
  const user = await getCurrentUser();
  const groups = await listGroupsFor(user.id);

  return (
    <>
      <p>
        Signed in as {user.name} ({user.email}).
      </p>
      {groups.length === 0 ? (
        <p>You&apos;re not in any groups yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {groups.map((group) => (
            <li key={group.id}>
              <Link href={`/groups/${group.id}`} className="text-blue-600 underline">
                {group.name}
              </Link>{" "}
              <span className="text-sm text-zinc-600">({group.role})</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
```

**Why**

- **The form passes `createGroup` straight to `useActionState`.** Your sign-up form wrapped its action in a `submit` function because it had more to do in the browser afterwards: sign in. This form has nothing more to do. When it works, the action redirects, so the form never sees a "success" state. It only ever gets `null` or an error.
- **`defaultValue={state?.name}` keeps what was typed after an error.** React empties a form after each submit. The action returns the name as it was typed, and the field starts from it again, as your sign-up form does with the name and email.
- **`Field` is your component from LD-02,** so the label, `aria-invalid` and the error message all work the same way here.
- **Only `MyGroups` sits inside `<Suspense>`.** It reads the session and the database, so it can only run when a request comes in. The heading and the form don't depend on who's asking, so Next.js builds them ahead of time and shows them at once.
- **This replaces your LD-02 placeholder.** "Signed in as" moves into `MyGroups`, which already has the user, so the page reads the session once rather than twice.
- **`key={group.id}`.** React needs a stable key for each item in a list, and the id is unique where the name isn't.
- **Good to know:** with Cache Components, Next.js keeps the page you just left in the browser, hidden, so going back is instant. If you look at the page in your browser's developer tools after creating a group, you'll see the old "My groups" heading still there, hidden. That's expected.

**Check.** With `pnpm dev` running, go through the whole journey:

1. Open <http://localhost:3000/groups>. It says you're not in any groups yet.
2. Press **Create group** with the name empty. "Enter a name for the group." appears under the field, and you stay on `/groups`.
3. Enter a name over 60 characters. "Use 60 characters or fewer." appears, and what you typed is still in the field.
4. Enter `  Climbing club  `, with spaces around it. You land on `/groups/` followed by a long id. The page shows "Climbing club", without the spaces, and "Your role: owner".
5. Follow **My groups**. The list shows "Climbing club (owner)". Create another group called `Book club`, then go back to **My groups**: "Book club" is now listed first.
6. Open Climbing club and copy its address. Sign out, sign up as a second user, and open the copied address. You see "Group not found". Change the last character of the id and try again: you get exactly the same page. The second user's list is empty.
7. Sign out and open the copied address again. You're sent to `/signin`.
8. Check the unique index. Run `mongosh` with the `MONGODB_URI` from your `.env.local`, then:

   ```js
   db.memberships.getIndexes()
   ```

   One of the indexes is named `user_1_group_1` and has `unique: true`. And `db.memberships.find()` shows exactly one membership for each group, with the role `owner`.

**Commit.**

```bash
git add src/app/groups/CreateGroupForm.tsx src/app/groups/page.tsx
git commit -m "feat(groups): add the create-group form and the My groups list (LD-03)"
```

## Step 7: Final checks and the pull request

Run all four checks. They must all pass:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

`pnpm build` lists `/groups` and `/groups/[groupId]` with a ◐: partly built ahead of time, with the rest streamed in on each request.

Then go through the **Definition of done** in the [epic](../tickets/LD-00-epic.md). In particular:

- No `console.log`, commented-out code or stray TODOs.
- `git status` shows nothing left over.

Push the branch and open the PR against `develop`:

```bash
gh auth status    # the active account must be your personal one, not your work one
git push -u origin LD-03-groups-membership
gh pr create --base develop --title "LD-03: Groups and membership"
```

Fill in the PR template from the epic. These are the decisions in this ticket that a reviewer will want to see under **Decisions and open questions**:

- The unique index on `user` and `group` is what stops duplicate memberships, not a check in code.
- Creating a group is two writes. If the membership fails, the group is deleted again, because transactions would need a replica set.
- A non-member and a made-up id get the same not-found page. It answers with status 200 and a `noindex` tag, because the check runs after the page has started streaming. A real 404 would need the check in the proxy.
- The tests mock only the session. Everything else, the database included, is real.

In **AI use**, say three things:

- you followed this guide, which Claude wrote
- Claude wrote the tests
- both are logged in `docs/ai-log.md`

Then tell me the PR is ready, and I'll review it.

## When something goes wrong

| What you see | Where to look |
|---|---|
| `Cannot find module './Group'` (or `'./Membership'`, `'./groups'`) in the tests | The file for that step is missing or misnamed. File names are case-sensitive: `Group.ts`, `Membership.ts`, `groups.ts` |
| ``OverwriteModelError: Cannot overwrite `Group` model once compiled`` (or `` `Membership` ``) | Steps 1 and 2: the last lines of the model file |
| A test about duplicates fails, or two memberships for the same user and group get saved | Step 2: the `membershipSchema.index(...)` line, with `{ unique: true }` |
| Someone else can open your group | Step 3: `findOne` must include `user: userId` as well as `group: groupId` |
| `CastError: Cast to ObjectId failed` when you open `/groups/something` | Step 3: the `isObjectIdOrHexString` line |
| After creating a group you land on "Group not found", and the group isn't in your list | Step 4: `redirect()` is inside the `try` block |
| Creating a group lands on Next.js's own "This page could not be found." | Step 5: the folder isn't named exactly `[groupId]`, or `page.tsx` is missing |
| "Next.js encountered uncached data during prerendering" in the terminal, naming `/groups/[groupId]` or `/groups` | Steps 5 and 6: the params or the session is read outside `<Suspense>` |
| The name you typed disappears after an error | Step 6: `defaultValue={state?.name}` on the field |
| `pnpm typecheck` fails in a test file before step 4 | Nothing's wrong: it passes once every file the tests import exists |

## If you look at other tutorials

Many tutorials were written for older versions of Next.js, or keep members in a different way. In this project:

- `params` is a promise: `const { groupId } = await params`. Older tutorials read `params.groupId` directly.
- `PageProps<"/groups/[groupId]">` is generated for you. You don't need to write the props type by hand.
- Members live in the `memberships` collection, not in an array on the group. So the membership check is one query for the user and the group together, not "find the group, then look for the user in its list".
- With Cache Components, `notFound()` inside `<Suspense>` answers with status 200 and a `noindex` tag. Tutorials that promise a 404 status were written before streaming worked this way.
- Group pages use `requireMembership()`. Don't use `Group.findById(groupId)` on its own: it finds the group for anyone who knows the id.
