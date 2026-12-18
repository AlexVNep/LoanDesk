# LD-06 guide: equipment

This guide takes you through [LD-06](../tickets/LD-06-equipment.md) one step at a time. By the end, a group's owners and members can add items of equipment, edit them and retire them. Everyone in the group, viewers included, can see the list of active items and each item's page.

There's nothing new about the shape of it: a model, three actions through the LD-04 wrapper, and some pages. What the ticket is really about are four habits that every later ticket needs:

- every query on a group's data names the group
- an action saves only the fields it means to save, never whatever the form sent
- a form's rules are written once
- checking a record and changing it happen in one step

Take your time over the **Why** sections.

## How to use this guide

- Do the steps in order. Each one builds on the one before.
- Type the code rather than pasting it. It's slower, but you notice the details, and the details are what the review looks at.
- Read the **Why** under each piece of code before you move on. In your PR you should be able to explain every line in your own words.
- Each step ends with a **Check**. Don't start the next step until it passes. If it doesn't, compare your files with the guide line by line, then look at [When something goes wrong](#when-something-goes-wrong). If you're still stuck, send me the command you ran and its full output.
- Each step ends with a **Commit**, so your history shows the work in small pieces.

The tests are already written. You make them pass, one step at a time.

## How the pieces fit together

1. **The form's rules** are a Zod schema for the name and the description, in a file of their own. Both actions check every form against it. In LD-07, the browser checks the form against the same schema before sending it.
2. **An item** records its group, name, description, status (`active` or `retired`), who added it and when. Nothing is ever deleted: retiring an item takes it out of use for good.
3. **The reading helpers** list a group's active items and find one item. Each takes the group's id, so an item in another group behaves as if it didn't exist. A list of roles, `EQUIPMENT_EDITORS`, says who may change equipment: owners and members.
4. **Three actions** add, edit and retire items, through `groupAction` with those roles. Editing and retiring first find the item in the group, then change it only if it's still active, in one step.
5. **Four pages** under `/groups/[groupId]/equipment`: the list, the add page, the item's page and the edit page, plus a not-found page for items.

## What you'll build

| Step | Files | What they do |
|---|---|---|
| 1 | `src/lib/equipmentForm.ts` | The form's rules, written once |
| 2 | `src/models/Equipment.ts` | The equipment model |
| 3 | `src/lib/equipment.ts` | Who may change equipment, and reading items |
| 4 | `src/app/groups/[groupId]/equipment/actions.ts` | Adding, editing and retiring |
| 5 | `src/app/groups/[groupId]/page.tsx`, `src/app/groups/[groupId]/equipment/page.tsx` | The list, and a link to it |
| 6 | `src/app/groups/[groupId]/equipment/[itemId]/` | The item's page, its not-found page and the Retire button |
| 7 | `src/app/groups/[groupId]/equipment/EquipmentForm.tsx`, `src/app/groups/[groupId]/equipment/new/page.tsx` | The form, and the page for adding an item |
| 8 | `src/app/groups/[groupId]/equipment/[itemId]/edit/page.tsx` | The page for editing an item |
| 9 | | Final checks and the pull request |

## Step 0: Get ready

Your LD-05 PR is merged, and your local `develop` already has it. Start the new branch from an up-to-date `develop`. The new test files and docs are already in your working copy, and `git switch -c` brings them along to the new branch:

```bash
git switch develop
git pull
git switch -c LD-06-equipment
git status
```

`git pull` says `Already up to date.` `git status` shows the tests and the docs, and nothing else:

- **`src/lib/equipmentForm.test.ts`** tests the rules for the name and the description.
- **`src/models/Equipment.test.ts`** tests the model.
- **`src/lib/equipment.test.ts`** tests the helpers that read items, including that another group's item isn't found.
- **`src/app/groups/[groupId]/equipment/actions.test.ts`** tests adding, editing and retiring. Every acceptance criterion has a test, and each test checks the result, the database and the one audit event the call wrote. `git status` shows it as the new folder `src/app/groups/[groupId]/equipment/`.
- **`docs/`** has this guide, the link to it from the ticket, and a new row in the AI log.

Commit the tests first, so your history shows them before the code. Then commit the docs:

```bash
git add src/lib/equipmentForm.test.ts src/models/Equipment.test.ts src/lib/equipment.test.ts "src/app/groups/[groupId]/equipment"
git commit -m "test(equipment): add failing tests for equipment (LD-06)"

git add docs
git commit -m "docs: add the LD-06 guide (LD-06)"
```

The quotes stop your shell from treating `[groupId]` as a pattern.

**Check.** Run the tests:

```bash
pnpm test
```

You should see `Test Suites: 4 failed, 17 passed, 21 total` and `Tests: 254 passed, 254 total`. The four new test files fail with `Cannot find module`, because the files they import don't exist yet. A file that can't load runs none of its tests, so the count of tests is still last ticket's.

Don't run `pnpm typecheck` until step 4. It fails until every file the tests import exists.

## Step 1: The form's rules, written once

Create `src/lib/equipmentForm.ts`:

```ts title="src/lib/equipmentForm.ts"
import { z } from "zod";

// The rules for an item's name and description, written once. The create and
// edit actions check every form against them on the server. LD-07 checks the
// same form in the browser with this schema too, so this file must only
// import things that work in a browser: never Mongoose, a model or the
// session.

export const EQUIPMENT_NAME_MAX = 80;
export const EQUIPMENT_DESCRIPTION_MAX = 500;

export const equipmentFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required.")
    .max(
      EQUIPMENT_NAME_MAX,
      `Name can be at most ${EQUIPMENT_NAME_MAX} characters.`,
    ),
  description: z
    .string()
    .trim()
    .max(
      EQUIPMENT_DESCRIPTION_MAX,
      `Description can be at most ${EQUIPMENT_DESCRIPTION_MAX} characters.`,
    ),
});
```

**Why**

- **The ticket asks for the rules to be defined once.** Both actions check forms against this schema, and in LD-07 the browser checks the same form against it before sending. If the limits were written in two places, sooner or later someone would change one and not the other, and the browser would accept what the server refuses, or the other way round.
- **The file imports only Zod.** LD-07 imports it into a client component, and everything a client component imports is sent to the browser. Mongoose and the models can't run in a browser, and the session code must never leave the server. That's why the schema has a file of its own instead of living in `src/lib/equipment.ts` (step 3).
- **`.trim()` comes before `.min()` and `.max()`.** The ticket says 1–80 characters *after trimming*. Zod runs the steps in order, so `"   "` becomes `""` and fails `min(1)`, and 80 characters with spaces around them pass.
- **The description has no `min()`.** It's optional, so an empty one is fine. It's still a `z.string()`, because the form always sends the field, even when it's empty.
- **A `z.object()` drops any field it doesn't list.** If a form also sends `status` or `group`, they aren't in the result, so an action can't save them by mistake. The test "keeps only the name and the description" checks it. That's the first of three things that stop an edit from changing an item's group, status or creator. Step 4 has the other two.
- **The limits are exported,** so the model (step 2) and LD-07's form use the same numbers.

**Check.** Run the schema's tests:

```bash
pnpm test equipmentForm
```

You should see `Tests: 17 passed`.

**Commit.**

```bash
git add src/lib/equipmentForm.ts
git commit -m "feat(equipment): add the rules for the equipment form (LD-06)"
```

## Step 2: The equipment model

Create `src/models/Equipment.ts`:

```ts title="src/models/Equipment.ts"
import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";
import {
  EQUIPMENT_DESCRIPTION_MAX,
  EQUIPMENT_NAME_MAX,
} from "@/lib/equipmentForm";

// An item starts active. Retiring it takes it out of use for good: there's
// no way back, and it's never deleted.
export const EQUIPMENT_STATUSES = ["active", "retired"] as const;
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

const equipmentSchema = new Schema(
  {
    group: { type: Schema.Types.ObjectId, ref: "Group", required: true },
    // The same limits as the form (src/lib/equipmentForm.ts), as a second
    // line of defence.
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: EQUIPMENT_NAME_MAX,
    },
    description: {
      type: String,
      trim: true,
      maxlength: EQUIPMENT_DESCRIPTION_MAX,
      default: "",
    },
    status: {
      type: String,
      enum: EQUIPMENT_STATUSES,
      required: true,
      default: "active",
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export type EquipmentFields = InferSchemaType<typeof equipmentSchema>;

// Reuse the model if it already exists, as in User.ts.
export const Equipment: Model<EquipmentFields> =
  (mongoose.models.Equipment as Model<EquipmentFields> | undefined) ??
  mongoose.model<EquipmentFields>("Equipment", equipmentSchema);
```

**Why**

- **It has the same shape as the other models.** `group` and `createdBy` are ids of documents in other collections, as in `Invite`.
- **The status is `active` or `retired`, and starts as `active`.** There's no `deleted`, because deleting is out of scope. A retired item stays in the database, so the audit log, and from LD-08 its bookings, still point at something.
- **The model has the form's limits too, as a second line of defence.** The actions check the form first, so people only ever see the form's messages. These stop a bug, or a script written later, from saving a 200-character name.
- **`default: ""` for the description,** so every item has a string, and the pages never have to check for a missing one.
- **There's no unique index on the name.** A club can own two tents. LD-07's tests rely on items sharing a name.
- **The collection is called `equipment`, not `equipments`.** Mongoose knows "equipment" has no plural. That's the name you'll use in `mongosh`.

**Check.** Run the model's tests:

```bash
pnpm test src/models/Equipment
```

You should see `Tests: 17 passed`.

**Commit.**

```bash
git add src/models/Equipment.ts
git commit -m "feat(equipment): add the Equipment model (LD-06)"
```

## Step 3: Who may change equipment, and reading items

Create `src/lib/equipment.ts`:

```ts title="src/lib/equipment.ts"
import mongoose from "mongoose";
import { notFound } from "next/navigation";
import dbConnect from "@/lib/mongodb";
import { Equipment, type EquipmentStatus } from "@/models/Equipment";
import type { Role } from "@/models/Membership";
import { User } from "@/models/User";

// Who may add, edit and retire a group's equipment, from the access rules in
// the epic. Viewers can only look. The actions and the pages both use this.
export const EQUIPMENT_EDITORS: readonly Role[] = ["owner", "member"];

export function canEditEquipment(role: Role): boolean {
  return EQUIPMENT_EDITORS.includes(role);
}

export type EquipmentSummary = { id: string; name: string };

// The group's active items, sorted by name.
export async function listActiveEquipment(
  groupId: string,
): Promise<EquipmentSummary[]> {
  await dbConnect();
  const items = await Equipment.find({ group: groupId, status: "active" })
    .select("name")
    // English sorting rules, so "apple" comes before "Bike". Without them,
    // MongoDB puts every capital letter before every small one.
    .collation({ locale: "en" })
    .sort({ name: 1 })
    .lean();

  return items.map((item) => ({ id: item._id.toString(), name: item.name }));
}

export type EquipmentItem = {
  id: string;
  name: string;
  description: string;
  status: EquipmentStatus;
  // The name of the person who added it.
  createdBy: string;
  createdAt: Date;
};

// One of the group's items, or null if the group has no item with that id.
// The group is part of the query, so an item in another group gives null
// too, as if it didn't exist: knowing an item's id isn't enough to see it.
export async function findEquipment(
  groupId: string,
  itemId: string,
): Promise<EquipmentItem | null> {
  // The id comes from the URL or a form, so it can be anything. Mongoose
  // would throw on one that isn't an ObjectId, so treat that as "no item".
  if (!mongoose.isObjectIdOrHexString(itemId)) return null;

  await dbConnect();
  const item = await Equipment.findOne({ _id: itemId, group: groupId })
    .select("name description status createdBy createdAt")
    .populate<{ createdBy: { name: string } | null }>({
      path: "createdBy",
      select: "name",
      model: User,
    })
    .lean();
  if (!item) return null;

  return {
    id: item._id.toString(),
    name: item.name,
    description: item.description,
    status: item.status,
    createdBy: item.createdBy?.name ?? "Unknown",
    createdAt: item.createdAt,
  };
}

// For the item pages, after requireMembership(): the item, or the not-found
// page if the group has no item with that id.
export async function requireEquipment(
  groupId: string,
  itemId: string,
): Promise<EquipmentItem> {
  const item = await findEquipment(groupId, itemId);
  if (!item) notFound();
  return item;
}
```

**Why**

- **Every function takes the group's id, and every query has it in.** This is the habit the whole ticket is about. `findEquipment` looks for `{ _id: itemId, group: groupId }`, never `findById(itemId)`. With `findById`, anyone in any group could open any item by putting its id in the address. That bug is called an IDOR, an *insecure direct object reference*. Ids aren't secrets: they're in every address, and an ObjectId starts with the time it was made, so ids made around the same time look alike.
- **Another group's item gives `null`, the same as an item that doesn't exist.** The access rules say that other groups' things behave as if they don't exist. So the pages show the not-found page for both, and the actions say "This item doesn't exist." for both.
- **`isObjectIdOrHexString()` comes first,** as in `findMembership()`. The id comes from the address, so it can be anything, and Mongoose throws on a value that isn't an ObjectId.
- **`EQUIPMENT_EDITORS` is the epic's access rules table, in one place.** The actions pass it to `groupAction` as their `roles`, and the pages call `canEditEquipment(role)` to decide whether to show the buttons. Both use the same list, so they can't disagree.
- **`requireEquipment()` goes with `requireMembership()`.** An item's page calls `requireMembership(groupId)` first, then `requireEquipment(group.id, itemId)` with the group that the membership check returned.
- **`.collation({ locale: "en" })` sorts the way people read.** By default MongoDB compares the characters' codes, so every capital letter comes before every small one, and "Zebra" comes before "apple". The test "lists the group's active items by name, ignoring case" checks the order.
- **`findEquipment()` returns a plain object with only what the pages need:** strings, a status and a date, not the Mongoose document. The name of the person who added the item comes from `populate()`, as the invites list gets the inviter's name.
- **The list returns only the id and the name,** because that's all it shows. LD-07 adds search, a filter and pages to it.

**Check.** Run the helpers' tests:

```bash
pnpm test src/lib/equipment.test
```

You should see `Tests: 18 passed`.

**Commit.**

```bash
git add src/lib/equipment.ts
git commit -m "feat(equipment): add helpers that read a group's equipment (LD-06)"
```

## Step 4: Adding, editing and retiring

Create `src/app/groups/[groupId]/equipment/actions.ts`:

```ts title="src/app/groups/[groupId]/equipment/actions.ts"
"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type ActionResult, groupAction, Refused } from "@/lib/actions";
import { EQUIPMENT_EDITORS, findEquipment } from "@/lib/equipment";
import { equipmentFormSchema } from "@/lib/equipmentForm";
import { Equipment } from "@/models/Equipment";

function itemNotFound(): Refused {
  return new Refused("rejected", "ITEM_NOT_FOUND", "This item doesn't exist.");
}

// Changes one of the group's items, but only while it's active: MongoDB
// checks and changes it in one step. Another request may retire the item
// after this one has read it. Then nothing changes, and this returns false.
async function changeIfActive(
  groupId: string,
  itemId: string,
  changes: { name: string; description: string } | { status: "retired" },
): Promise<boolean> {
  const { matchedCount } = await Equipment.updateOne(
    { _id: itemId, group: groupId, status: "active" },
    { $set: changes },
  );
  // Whether MongoDB found the item in this group, still active.
  return matchedCount === 1;
}

export type EquipmentFormState = ActionResult<{
  groupId: string;
  itemId: string;
}> | null;

// Adding an item

const create = groupAction({
  name: "equipment.create",
  roles: EQUIPMENT_EDITORS,
  schema: equipmentFormSchema,
  run: async ({ name, description }, { user, group, setTarget }) => {
    // The group comes from the membership check and the creator from the
    // session. Nothing but the name and the description comes from the form.
    const item = await Equipment.create({
      group: group.id,
      name,
      description,
      createdBy: user.id,
    });

    const itemId = item._id.toString();
    setTarget("equipment", itemId);
    return { groupId: group.id, itemId };
  },
});

// On success it opens the new item's page. redirect() happens here, after
// the wrapper has written the audit event, as in createGroup.
export async function createEquipment(
  previous: EquipmentFormState,
  formData: FormData,
): Promise<EquipmentFormState> {
  const result = await create(previous, formData);
  if (result.ok) {
    redirect(`/groups/${result.data.groupId}/equipment/${result.data.itemId}`);
  }
  return result;
}

// Editing an item

const edit = groupAction({
  name: "equipment.edit",
  roles: EQUIPMENT_EDITORS,
  // Which item, plus the form's two fields. Anything else the form sends,
  // such as a group or a status, is dropped here.
  schema: equipmentFormSchema.extend({ itemId: z.string() }),
  run: async ({ itemId, name, description }, { group, setTarget }) => {
    const item = await findEquipment(group.id, itemId);
    if (!item) throw itemNotFound();
    setTarget("equipment", item.id);

    if (!(await changeIfActive(group.id, item.id, { name, description }))) {
      throw new Refused(
        "rejected",
        "ITEM_RETIRED",
        "Retired items can't be edited.",
      );
    }
    return { groupId: group.id, itemId: item.id };
  },
});

export async function editEquipment(
  previous: EquipmentFormState,
  formData: FormData,
): Promise<EquipmentFormState> {
  const result = await edit(previous, formData);
  if (result.ok) {
    redirect(`/groups/${result.data.groupId}/equipment/${result.data.itemId}`);
  }
  return result;
}

// Retiring an item

const retire = groupAction({
  name: "equipment.retire",
  roles: EQUIPMENT_EDITORS,
  schema: z.object({ itemId: z.string() }),
  run: async ({ itemId }, { group, setTarget }) => {
    const item = await findEquipment(group.id, itemId);
    if (!item) throw itemNotFound();
    setTarget("equipment", item.id);

    if (!(await changeIfActive(group.id, item.id, { status: "retired" }))) {
      throw new Refused(
        "rejected",
        "ALREADY_RETIRED",
        "This item is already retired.",
      );
    }
    return { itemId: item.id };
  },
});

export type RetireEquipmentState = ActionResult<{ itemId: string }> | null;

export async function retireEquipment(
  previous: RetireEquipmentState,
  formData: FormData,
): Promise<RetireEquipmentState> {
  const result = await retire(previous, formData);
  // Show the item as retired.
  if (result.ok) refresh();
  return result;
}
```

**Why**

- **All three are `groupAction`s with `roles: EQUIPMENT_EDITORS`.** The wrapper checks the session, the membership and the role, and writes the audit event. A viewer gets `ROLE_NOT_ALLOWED` and a `denied` event, whatever the page showed them.
- **The group comes from the wrapper (`group.id`), and the creator from the session (`user.id`).** The form's `groupId` is only a claim until the wrapper has checked the membership. Never take a group, a status or a creator from the form.
- **Editing changes the name and the description, and nothing else.** Three things make sure of it: the schema drops other fields (step 1), `run` takes only `name` and `description` from its input, and the update sets only the fields it's given. The tempting shortcut is `Equipment.findByIdAndUpdate(itemId, Object.fromEntries(formData))`: whatever the form sends gets saved. Someone could add `status=active` to bring a retired item back, or `group=…` to move it to another group. That bug is called *mass assignment*. The test "changes only the name and the description, whatever else the form sends" sends all three fields.
- **Editing and retiring find the item in the group first.** `findEquipment(group.id, itemId)` gives `null` for another group's item, so the action says "This item doesn't exist." The audit event only gets the item as its target once it's found, so an event never points at another group's item. The test "can't move an item to another group the user is in" signs in as someone in both groups, who sends one group's id with the other group's item.
- **`changeIfActive()` checks and changes the item in one step.** Its filter has `status: "active"`, so MongoDB only changes the item if it's still active at that moment. If you read the item, checked `item.status` and then saved, another request could retire the item in between: the edit would land on a retired item, or two retires would both succeed and write two success events. It's the same idea as `changePending()` in LD-05. Two tests check it: one retires the tent between the edit reading it and saving it, and one sends five retires at the same moment.
- **If nothing matched, the item was retired.** It's in this group, because it was just found, and items are never deleted, so its status is the only reason left. Editing then says "Retired items can't be edited." (`ITEM_RETIRED`) and retiring says "This item is already retired." (`ALREADY_RETIRED`). Both are `rejected`, because they're rules about the item, not about who's asking.
- **The update's filter names the group too,** even though `findEquipment()` has already checked it. With every query on a group's data naming the group, a reviewer can check each query on its own, without tracing where its id came from.
- **`equipmentFormSchema.extend({ itemId: z.string() })`** adds the item's id for editing, without changing the shared rules.
- **Adding and editing open the item's page. Retiring refreshes it.** As since LD-04, `redirect()` comes after the wrapper, never inside `run`. Retiring happens on the item's page, which should then show the item as retired, so the action calls `refresh()` when it succeeds, as revoking an invite does.
- **Adding and editing share one result type, `EquipmentFormState`,** because both return the group and the item. The form in step 7 works with either action.

**Check.** Run the actions' tests, then everything, then the type check and lint:

```bash
pnpm test equipment/actions
pnpm test
pnpm typecheck
pnpm lint
```

You should see `Tests: 48 passed` for the actions, then `Test Suites: 21 passed` and `Tests: 354 passed` for everything. The type check passes now, because every file the tests import exists. Lint passes too.

Use `equipment/actions`, not the full path, to pick the test file. Jest reads the pattern as a regular expression, where `[groupId]` means "any one of the letters g, r, o, u, p, I and d", so the full path matches nothing.

**Commit.**

```bash
git add "src/app/groups/[groupId]/equipment/actions.ts"
git commit -m "feat(equipment): add, edit and retire items (LD-06)"
```

## Step 5: The equipment list

Replace `src/app/groups/[groupId]/page.tsx`. Only the Equipment link is new:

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
      <Link
        href={`/groups/${group.id}/equipment`}
        className="self-start text-blue-600 underline"
      >
        Equipment
      </Link>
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

Create `src/app/groups/[groupId]/equipment/page.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/page.tsx"
import Link from "next/link";
import { Suspense } from "react";
import { canEditEquipment, listActiveEquipment } from "@/lib/equipment";
import { requireMembership } from "@/lib/groups";

export default function EquipmentPage({
  params,
}: PageProps<"/groups/[groupId]/equipment">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <EquipmentList params={params} />
      </Suspense>
    </main>
  );
}

async function EquipmentList({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);
  const items = await listActiveEquipment(group.id);

  return (
    <>
      <Link
        href={`/groups/${group.id}`}
        className="self-start text-blue-600 underline"
      >
        {group.name}
      </Link>
      <h1 className="text-2xl font-bold">Equipment</h1>
      {canEditEquipment(role) && (
        <Link
          href={`/groups/${group.id}/equipment/new`}
          className="self-start rounded bg-blue-600 px-4 py-2 font-medium text-white"
        >
          Add an item
        </Link>
      )}
      {items.length === 0 ? (
        <p>No active items.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/groups/${group.id}/equipment/${item.id}`}
                className="text-blue-600 underline"
              >
                {item.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
```

**Why**

- **Everyone in the group gets the Equipment link and the list.** The access rules let viewers see the equipment.
- **The list is read with `group.id` from `requireMembership()`,** not the id from the address, as on the invites page. Someone outside the group gets the group's not-found page before any item is read.
- **Add an item only shows for owners and members.** Hiding it keeps the page tidy, but anyone can type the address. The add page (step 7) and the action check the role again.
- **Only active items, sorted by name.** Retired items drop out of the list. Their pages still work (step 6), and LD-07 adds a filter to find them.

**Check.** Lint and type-check:

```bash
pnpm lint
pnpm typecheck
```

Both pass. If your editor underlines `PageProps<"/groups/[groupId]/equipment">`, saying it doesn't satisfy `AppRoutes`, that's Next.js's list of routes being older than the new page: `pnpm typecheck` (or a running `pnpm dev`) brings it up to date. The same goes for each new page in steps 6 to 8.

Then, with `pnpm dev` running, try it in the browser:

1. Open one of your groups. Under "Your role" there's an **Equipment** link. Open it.
2. You see "Equipment", a link back to the group, "No active items." and, if you're an owner or a member, an **Add an item** button. Don't press it yet: its page comes in step 7.

**Commit.**

```bash
git add "src/app/groups/[groupId]/page.tsx" "src/app/groups/[groupId]/equipment/page.tsx"
git commit -m "feat(equipment): list a group's active equipment (LD-06)"
```

## Step 6: The item's page

Create `src/app/groups/[groupId]/equipment/[itemId]/RetireEquipmentForm.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/[itemId]/RetireEquipmentForm.tsx"
"use client";

import { useActionState } from "react";
import { retireEquipment } from "../actions";

type Props = { groupId: string; itemId: string; name: string };

export function RetireEquipmentForm({ groupId, itemId, name }: Props) {
  const [state, formAction, pending] = useActionState(retireEquipment, null);

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        // Retiring can't be undone, so ask first. Cancelling stops the form
        // from being sent.
        if (!window.confirm(`Retire ${name}? This can't be undone.`)) {
          event.preventDefault();
        }
      }}
      className="flex flex-col gap-1"
    >
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="itemId" value={itemId} />
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded border border-red-600 px-3 py-1 text-red-600 disabled:opacity-50"
      >
        {pending ? "Retiring…" : "Retire"}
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

Create `src/app/groups/[groupId]/equipment/[itemId]/page.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/[itemId]/page.tsx"
import Link from "next/link";
import { Suspense } from "react";
import { canEditEquipment, requireEquipment } from "@/lib/equipment";
import { requireMembership } from "@/lib/groups";
import { RetireEquipmentForm } from "./RetireEquipmentForm";

export default function ItemPage({
  params,
}: PageProps<"/groups/[groupId]/equipment/[itemId]">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <Item params={params} />
      </Suspense>
    </main>
  );
}

async function Item({
  params,
}: {
  params: Promise<{ groupId: string; itemId: string }>;
}) {
  const { groupId, itemId } = await params;
  const { group, role } = await requireMembership(groupId);
  // Looked up in the group from the membership check, not the one in the
  // URL, so another group's item gives the not-found page.
  const item = await requireEquipment(group.id, itemId);
  const retired = item.status === "retired";

  return (
    <>
      <Link
        href={`/groups/${group.id}/equipment`}
        className="self-start text-blue-600 underline"
      >
        Equipment
      </Link>
      <h1 className="text-2xl font-bold">{item.name}</h1>
      <p>Status: {retired ? "Retired" : "Active"}</p>
      {item.description && (
        <p className="whitespace-pre-line">{item.description}</p>
      )}
      <p className="text-sm text-zinc-600">
        Added by {item.createdBy} on{" "}
        <time dateTime={item.createdAt.toISOString()}>
          {item.createdAt.toLocaleDateString("en-GB", { dateStyle: "long" })}
        </time>
      </p>
      {canEditEquipment(role) && !retired && (
        <div className="flex items-start gap-4">
          <Link
            href={`/groups/${group.id}/equipment/${item.id}/edit`}
            className="rounded border border-zinc-400 px-3 py-1"
          >
            Edit
          </Link>
          <RetireEquipmentForm
            groupId={group.id}
            itemId={item.id}
            name={item.name}
          />
        </div>
      )}
    </>
  );
}
```

Create `src/app/groups/[groupId]/equipment/[itemId]/not-found.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/[itemId]/not-found.tsx"
import Link from "next/link";

// Shown for an item that doesn't exist, for one in another group, and for
// any item in a group you're not in. The words are the same for all three,
// so the page doesn't reveal which it was.
export default function ItemNotFound() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <h1 className="text-2xl font-bold">Item not found</h1>
      <p>
        This item doesn&apos;t exist, or you&apos;re not a member of its group.
      </p>
      <Link href="/groups" className="self-start text-blue-600 underline">
        Back to my groups
      </Link>
    </main>
  );
}
```

**Why**

- **Two lookups, in this order:** `requireMembership(groupId)`, then `requireEquipment(group.id, itemId)`. An item from another group gives the not-found page, even to someone who's a member of both groups, because the item is looked for in the group in the address.
- **The not-found page has its own words.** `notFound()` shows the nearest `not-found.tsx` at or above the page that called it. Without this file, the group's would show, saying "Group not found". The words don't say whether the item doesn't exist, is in another group, or is in a group you're not in.
- **A retired item keeps its page,** with "Status: Retired" and no Edit or Retire. The ticket says retired items can't be edited, so the page doesn't offer it, and the action refuses it anyway.
- **Edit and Retire only show for owners and members, on active items.** That's tidiness again: the actions decide.
- **The Retire button asks first.** Retiring can't be undone, because bringing an item back is out of scope. `window.confirm()` shows the browser's own box with OK and Cancel. If the user cancels, `event.preventDefault()` stops the form from being submitted, and React doesn't call the action. Nothing is sent, so no audit event is written.
- **`whitespace-pre-line` keeps the line breaks typed in the description.** React escapes the text it shows, so a description can never add HTML to the page.
- **The date is formatted on the server,** in the server's time zone, as on the invites page. `<time dateTime>` keeps the exact time in a form programs can read.
- **The Edit link goes to a page that comes in step 8.**

**Check.** Lint and type-check again:

```bash
pnpm lint
pnpm typecheck
```

Both pass. You can't add an item in the browser until step 7, so check the not-found page for now, with `pnpm dev` running:

1. Open your group's Equipment page and add `/made-up` to the end of the address. You see "Item not found".
2. Replace `made-up` with `000000000000000000000000`, a valid id that matches no item. You see "Item not found" again.

**Commit.**

```bash
git add "src/app/groups/[groupId]/equipment/[itemId]"
git commit -m "feat(equipment): add the item page and retiring (LD-06)"
```

## Step 7: Adding an item

Create `src/app/groups/[groupId]/equipment/EquipmentForm.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/EquipmentForm.tsx"
"use client";

import { useActionState } from "react";
import Field from "@/components/Field";
import { createEquipment, editEquipment } from "./actions";

type Props = {
  groupId: string;
  // To edit an item, what it says now. Without one, the form adds an item.
  item?: { id: string; name: string; description: string };
};

// The add and edit forms. They only come back when something went wrong:
// when the action works, it opens the item's page instead.
export function EquipmentForm({ groupId, item }: Props) {
  const [state, formAction, pending] = useActionState(
    item ? editEquipment : createEquipment,
    null,
  );
  const failure = state?.ok === false ? state : null;
  const descriptionError = failure?.fieldErrors?.description?.[0];

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="groupId" value={groupId} />
      {item && <input type="hidden" name="itemId" value={item.id} />}
      <Field
        name="name"
        label="Name"
        defaultValue={failure?.values.name ?? item?.name}
        error={failure?.fieldErrors?.name?.[0]}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="description" className="font-medium">
          Description (optional)
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          defaultValue={failure?.values.description ?? item?.description}
          aria-invalid={descriptionError ? true : undefined}
          aria-describedby={descriptionError ? "description-error" : undefined}
          className="rounded border border-zinc-400 px-3 py-2"
        />
        {descriptionError && (
          <p id="description-error" className="text-sm text-red-600">
            {descriptionError}
          </p>
        )}
      </div>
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
        {pending ? "Saving…" : item ? "Save changes" : "Add item"}
      </button>
    </form>
  );
}
```

Create `src/app/groups/[groupId]/equipment/new/page.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/new/page.tsx"
import Link from "next/link";
import { Suspense } from "react";
import { canEditEquipment } from "@/lib/equipment";
import { requireMembership } from "@/lib/groups";
import { EquipmentForm } from "../EquipmentForm";

export default function NewItemPage({
  params,
}: PageProps<"/groups/[groupId]/equipment/new">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <NewItem params={params} />
      </Suspense>
    </main>
  );
}

async function NewItem({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);

  return (
    <>
      <Link
        href={`/groups/${group.id}/equipment`}
        className="self-start text-blue-600 underline"
      >
        Equipment
      </Link>
      <h1 className="text-2xl font-bold">Add an item</h1>
      {canEditEquipment(role) ? (
        <EquipmentForm groupId={group.id} />
      ) : (
        <p>Viewers can see the equipment, but can&apos;t add or change it.</p>
      )}
    </>
  );
}
```

**Why**

- **One form for adding and editing.** Given an `item`, it sends the item's id and calls `editEquipment`. Without one, it calls `createEquipment`. LD-07 adds checks in the browser to this one form.
- **Each error shows against its field.** The wrapper returns the errors by field name. The name's goes to `Field`, and the description's goes under the text area, linked with `aria-describedby` as `Field` does it, so a screen reader reads the message with the field.
- **After an error, the form shows what was typed,** from `failure.values`. React resets a form after an action, and the new `defaultValue` puts the text back. Text boxes and text areas both take a new default. A drop-down doesn't, which is why LD-05 used radio buttons.
- **`noValidate` and no `maxLength`, for now.** Every rule is checked on the server, so you can see its messages. LD-07 adds checks in the browser, before anything is sent.
- **The add page checks the role itself.** A viewer who types the address sees a sentence instead of the form. The action would refuse them anyway.
- **`/equipment/new` never reaches the item's page.** A folder with a fixed name (`new`) wins over a dynamic one (`[itemId]`), so Next.js never looks for an item called "new".

**Check.** Lint and type-check:

```bash
pnpm lint
pnpm typecheck
```

Both pass. Then, with `pnpm dev` running, try it in the browser:

1. Open your group's Equipment page and press **Add an item**.
2. Press **Add item** with the name empty and `Sleeps four.` as the description. "Name is required." appears under Name, and the description is still there.
3. Type a name longer than 80 characters and press **Add item**. You see "Name can be at most 80 characters.", and the name is still there.
4. Type `  Tent  ` as the name and a description on two lines. Press **Add item**. You land on the tent's page: "Tent", without the spaces, then "Status: Active", the description on two lines, and "Added by" your name and today's date.
5. Press **Equipment**: the tent is in the list. Add `bike` and `Axe` the same way. The list reads Axe, bike, Tent.
6. Open bike and press **Retire**. The browser asks "Retire bike? This can't be undone." Press **Cancel**: nothing changes. Press **Retire** again, then **OK**. The page shows "Status: Retired", without Edit or Retire. Back on the list, bike has gone.
7. Look at the items in `mongosh`:

   ```js
   db.equipment.find({}, { name: 1, status: 1, group: 1, createdBy: 1 })
   ```

   There are three, each with your group's id and your user's id, and bike is `retired`.

**Commit.**

```bash
git add "src/app/groups/[groupId]/equipment/EquipmentForm.tsx" "src/app/groups/[groupId]/equipment/new"
git commit -m "feat(equipment): add the form for adding items (LD-06)"
```

## Step 8: Editing an item

Create `src/app/groups/[groupId]/equipment/[itemId]/edit/page.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/[itemId]/edit/page.tsx"
import Link from "next/link";
import { Suspense } from "react";
import { canEditEquipment, requireEquipment } from "@/lib/equipment";
import { requireMembership } from "@/lib/groups";
import { EquipmentForm } from "../../EquipmentForm";

export default function EditItemPage({
  params,
}: PageProps<"/groups/[groupId]/equipment/[itemId]/edit">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <EditItem params={params} />
      </Suspense>
    </main>
  );
}

async function EditItem({
  params,
}: {
  params: Promise<{ groupId: string; itemId: string }>;
}) {
  const { groupId, itemId } = await params;
  const { group, role } = await requireMembership(groupId);
  const item = await requireEquipment(group.id, itemId);

  let content;
  if (!canEditEquipment(role)) {
    content = (
      <p>Viewers can see the equipment, but can&apos;t add or change it.</p>
    );
  } else if (item.status === "retired") {
    content = <p>Retired items can&apos;t be edited.</p>;
  } else {
    // Only what the form shows. The rest of the item stays on the server.
    content = (
      <EquipmentForm
        groupId={group.id}
        item={{
          id: item.id,
          name: item.name,
          description: item.description,
        }}
      />
    );
  }

  return (
    <>
      <Link
        href={`/groups/${group.id}/equipment/${item.id}`}
        className="self-start text-blue-600 underline"
      >
        {item.name}
      </Link>
      <h1 className="text-2xl font-bold">Edit item</h1>
      {content}
    </>
  );
}
```

**Why**

- **The same two lookups as the item's page,** so another group's item gives the same not-found page.
- **Viewers and retired items get a sentence, not the form.** The action checks both again. Someone else could retire the item while your form is open, and then saving shows "Retired items can't be edited." under the form.
- **The form only gets the id, the name and the description.** A client component's props are sent to the browser, so pass what the form needs, not the whole item. Here nothing in the item is private, but it's the habit that keeps a password hash (LD-02) from ending up in a page one day.
- **Saving opens the item's page,** which shows the new name.

**Check.** Lint and type-check:

```bash
pnpm lint
pnpm typecheck
```

Both pass. Then, with `pnpm dev` running, try it in the browser:

1. Open Tent and press **Edit**. The form shows its name and description.
2. Clear the name and press **Save changes**. You see "Name is required.", and the description is still there.
3. Type `Big tent` as the name, change the description and press **Save changes**. You land on the item's page with the new name and description. The list says Big tent.
4. Type the edit address of bike, the retired item: `/groups/<group id>/equipment/<bike's id>/edit`. You see "Retired items can't be edited." and no form.
5. If the group has a viewer, sign in as them (or invite one as a viewer, as in LD-05). They see the list and each item, but no Add an item, Edit or Retire. Typing the add or edit address shows "Viewers can see the equipment, but can't add or change it."
6. Look at the newest audit events in `mongosh`:

   ```js
   db.auditevents.find({ action: /^equipment\./ }, { action: 1, outcome: 1, reason: 1, target: 1 }).sort({ at: -1 }).limit(4)
   ```

   Newest first: `equipment.edit` with `success`, `equipment.edit` with `rejected` and `INVALID_INPUT`, `equipment.retire` with `success`, and `equipment.create` with `success` for Axe. Each has the item as its `target`, apart from the rejected edit, which never got as far as finding the item. The cancelled retire wrote nothing.

**Commit.**

```bash
git add "src/app/groups/[groupId]/equipment/[itemId]/edit"
git commit -m "feat(equipment): add the edit page (LD-06)"
```

## Step 9: Final checks and the pull request

Run all four checks. They must all pass:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

The build lists the four equipment pages as `◐`, like the other group pages.

Then go through the **Definition of done** in the [epic](../tickets/LD-00-epic.md). In particular:

- No `console.log`, commented-out code or stray TODOs.
- `git status` shows nothing left over.

Push the branch and open the PR against `develop`:

```bash
gh auth status    # the active account must be your personal one, not your work one
git push -u origin LD-06-equipment
gh pr create --base develop --title "LD-06: Equipment"
```

Fill in the PR template from the epic. These are the decisions in this ticket that a reviewer will want to see under **Decisions and open questions**:

- **The form's rules are in `src/lib/equipmentForm.ts`, which imports only Zod,** so LD-07 can use them in the browser. The model uses the same limits as a second line of defence.
- **Every query on equipment names the group,** when reading and when writing. Another group's item behaves as if it didn't exist: the pages show not-found, and the actions say `ITEM_NOT_FOUND` and record no target.
- **Editing saves only the name and the description.** A form that also sends a group, a status or a creator changes nothing else.
- **Editing and retiring change an item only while it's still active, in one database call** (`changeIfActive()`). Of five retires at the same moment, one succeeds.
- **`EQUIPMENT_EDITORS` (owners and members) is used both by the actions' role check and by the pages' buttons.**
- **Adding and editing open the item's page. Retiring stays on it and refreshes it.**
- **Retiring asks for confirmation in the browser.** Cancelling sends nothing, so there's no audit event for it.
- **The list sorts by name with English collation,** so capital letters don't decide the order.
- **Retired items keep their page,** without Edit or Retire, so LD-07's Retired filter has somewhere to link to.
- **Open question: the last edit wins.** If two people edit the same item at the same time, the second save replaces the first without either of them knowing. Is that acceptable, or should edits carry a version number, so the second one is refused?
- **Still open from LD-04:** a form sent after the session has ended is stopped by the proxy, with no message and no audit event. That applies to these forms too.

In **AI use**, say three things:

- you followed this guide, which Claude wrote
- Claude wrote the tests
- both are logged in `docs/ai-log.md`

Then tell me the PR is ready, and I'll review it.

## When something goes wrong

| What you see | Where to look |
|---|---|
| `Cannot find module './equipmentForm' from 'src/lib/equipmentForm.test.ts'`, or the same for `./Equipment`, `./equipment` or `./actions` | Expected until the step that creates that file. After that step, the file is missing or has a different name or folder. Jest names it relative to the folder it looked in. |
| `Pattern: src/app/groups/[groupId]/equipment - 0 matches` | Jest reads the pattern as a regular expression, and the brackets mean something there. Use `pnpm test equipment/actions`. |
| Your editor says `Type '"/groups/[groupId]/equipment/[itemId]"' does not satisfy the constraint 'AppRoutes'` | Next.js's list of routes is older than the page. Run `pnpm typecheck`, or keep `pnpm dev` running while you add pages. Restart the TypeScript server in your editor if the line stays. |
| These five fail together: "can't move an item to another group the user is in", "can't edit another group's item, even with its id", "can't retire another group's item, even with its id", "doesn't find another group's item, even with its id" and "gives not-found for another group's item" | `findEquipment()` looks the item up without the group, for example with `findById(itemId)`. Use `findOne({ _id: itemId, group: groupId })`. |
| "retires an item once when it's retired five times at the same moment" fails with `Expected length: 1` and `Received length: 5` | The filter in `changeIfActive()` is missing `status: "active"`, so every request that found the item active changes it. |
| "doesn't change an item that's retired after the edit has read it" fails | The action decides from the `status` it read, then saves without `status: "active"` in the update's filter. The check and the change must be one database call. |
| "lists the group's active items by name, ignoring case" fails, with "apple corer" after "Bike" | `.collation({ locale: "en" })` is missing from `listActiveEquipment()`. |
| "changes only the name and the description, whatever else the form sends" fails | The edit saves more than `{ name, description }`, for example by passing on the whole input or the form's data. |
| `Only async functions are allowed to be exported in a "use server" file.` from `pnpm build` | Something other than an async function is exported from `actions.ts`, such as `EQUIPMENT_EDITORS` or a schema. Shared things go in `src/lib`. Exporting a `type` is fine. |
| An item that doesn't exist shows "Group not found" | `not-found.tsx` isn't in `src/app/groups/[groupId]/equipment/[itemId]/`, or has another name. |
| Pressing **Retire** and then **Cancel** still retires the item | `event.preventDefault()` is missing from the `onSubmit` in `RetireEquipmentForm.tsx`, or the check is the wrong way round. |

## If you look at other tutorials

- **`findByIdAndUpdate(id, req.body)` and `Model.create(req.body)`.** Many tutorials save the request as it is. That's the mass-assignment bug from step 4: list the fields you mean to save.
- **`findById()` everywhere.** Fine in an app with one user's data. Here every record belongs to a group, so every query names the group.
- **Deleting instead of retiring.** Most CRUD tutorials delete. Here, retiring keeps the item, so bookings (LD-08) and the audit log can still point at it.
- **Read, check, then `save()`.** A common way to write "only if it's still active". It leaves a gap between the check and the save, which another request can use. Put the condition in the update's filter.
- **`revalidatePath()` before `redirect()`.** Next.js's docs do this for pages whose data is cached with `"use cache"`. These pages read the session, so they're rendered for every request, and the list and the item's page already show the new data. The browser check confirmed it.
- **HTML `required` and `maxLength`.** They help, but anyone can send a form without them, so the server must check anyway. LD-07 adds checks in the browser that use the same schema as the server.
