# LD-07 guide: equipment dashboard

This guide takes you through [LD-07](../tickets/LD-07-equipment-dashboard.md) one step at a time. By the end, a group's equipment list has a search box, a status filter and pages of 20, all kept in the page's address. The add and edit form checks each field in the browser as soon as the user leaves it, before anything is sent.

The ticket is about four habits:

- what someone can type into an address is input too, so read it with rules that fall back to something safe
- search text is matched exactly as typed, never treated as a pattern
- splitting a list into pages needs an order that never changes
- checking a form in the browser is for the user's convenience: the server still checks everything

Take your time over the **Why** sections.

## How to use this guide

- Do the steps in order. Each one builds on the one before.
- Type the code rather than pasting it. It's slower, but you notice the details, and the details are what the review looks at.
- Read the **Why** under each piece of code before you move on. In your PR you should be able to explain every line in your own words.
- Each step ends with a **Check**. Don't start the next step until it passes. If it doesn't, compare your files with the guide line by line, then look at [When something goes wrong](#when-something-goes-wrong). If you're still stuck, send me the command you ran and its full output.
- Each step ends with a **Commit**, so your history shows the work in small pieces.

The tests are already written. You make them pass, one step at a time.

## How the pieces fit together

1. **The list's address holds its state:** `?q=tent&status=all&page=2`. A small module reads those three values with a Zod schema that turns anything unexpected into the default, and writes them back into addresses for the links.
2. **`searchEquipment()`** turns them into one MongoDB filter that always names the group. It counts the matches and fetches one page of 20, sorted by name and then by id. **`groupHasEquipment()`** tells "No items yet" apart from "No items match your search".
3. **The list page stays a server component.** It reads the address, and the browser only needs a search form and plain links, so nothing is fetched from the browser and TanStack Query isn't needed.
4. **The add and edit form uses React Hook Form** with LD-06's schema. It checks a field when the user leaves it, and sends the form only when every field passes. The server action checks it again.
5. **Component tests run in a simulated browser** (jsdom), in a second Jest project next to the server tests.

## What you'll build

| Step | Files | What they do |
|---|---|---|
| 1 | `package.json`, `jest.config.ts` | Component tests in a simulated browser |
| 2 | `src/lib/equipmentQuery.ts` | Reading the list's address, and writing it for links |
| 3 | `src/lib/equipment.ts` | Searching, filtering and paging a group's equipment |
| 4 | `src/app/groups/[groupId]/equipment/EquipmentSearch.tsx`, `src/app/groups/[groupId]/equipment/page.tsx` | The search box and the status filter |
| 5 | `src/app/groups/[groupId]/equipment/Pagination.tsx`, `src/app/groups/[groupId]/equipment/page.tsx` | Pages of 20 |
| 6 | `package.json`, `src/components/Field.tsx`, `src/app/groups/[groupId]/equipment/EquipmentForm.tsx` | Checking the form in the browser |
| 7 | | Final checks and the pull request |

## Step 0: Get ready

Your LD-06 PR is merged, and your local `develop` already has it. Start the new branch from an up-to-date `develop`. The new tests and docs are already in your working copy, and `git switch -c` brings them along to the new branch:

```bash
git switch develop
git pull
git switch -c LD-07-equipment-dashboard
git status
```

`git pull` says `Already up to date.` `git status` shows the tests and the docs, and nothing else:

- **`src/lib/equipmentQuery.test.ts`** (new) tests reading the list's address: invalid pages, unknown statuses, and the addresses the links use.
- **`src/lib/equipment.test.ts`** (changed) replaces the four tests of `listActiveEquipment()` with tests of `searchEquipment()` and `groupHasEquipment()`: searching, special characters, each filter, page boundaries, and items with the same name split across two pages.
- **`src/app/groups/[groupId]/equipment/EquipmentForm.test.tsx`** (new) tests the form in a simulated browser: errors appear when the user leaves a field or submits, nothing is sent while a field is wrong, the server's errors show against their field, and the button is disabled while saving.
- **`docs/`** has this guide, the link to it from the ticket, and a new row in the AI log.

Commit the tests first, so your history shows them before the code. Then commit the docs:

```bash
git add src/lib/equipmentQuery.test.ts src/lib/equipment.test.ts "src/app/groups/[groupId]/equipment/EquipmentForm.test.tsx"
git commit -m "test(equipment): add failing tests for the equipment dashboard (LD-07)"

git add docs
git commit -m "docs: add the LD-07 guide (LD-07)"
```

The quotes stop your shell from treating `[groupId]` as a pattern.

**Check.** Run the tests:

```bash
pnpm test
```

You should see `Test Suites: 3 failed, 20 passed, 23 total` and `Tests: 28 failed, 350 passed, 378 total`:

- `equipmentQuery.test.ts` fails with `Cannot find module './equipmentQuery'`, because step 2 creates it.
- `EquipmentForm.test.tsx` fails with `Cannot find module '@testing-library/react'`, because step 1 installs it.
- In `equipment.test.ts`, the 28 new tests fail, because `searchEquipment()` and `groupHasEquipment()` don't exist yet. The file's 14 other tests pass.
- 350 is last ticket's 354, minus the four `listActiveEquipment()` tests.

`pnpm typecheck` fails until step 3, for the same reasons.

## Step 1: Component tests in a simulated browser

So far, every test has run in Node, each test file with its own database. A test of the form needs more than that: elements, focus, typing and leaving a field. jsdom provides those in Node. It's a browser without a screen.

Install the testing packages, at these exact versions:

```bash
pnpm add -D jest-environment-jsdom@30.5.2 @testing-library/react@16.3.3 @testing-library/dom@10.4.2 @testing-library/user-event@14.6.15
```

pnpm may end with a box saying `Ignored build scripts: @parcel/watcher…, mongodb-memory-server…`. That's expected, and was true before. Leave it.

Then replace `jest.config.ts`:

```ts title="jest.config.ts"
import type { Config } from "jest";
import nextJest from "next/jest.js";

const createJestConfig = nextJest({
  dir: "./",
});

// Jest doesn't read tsconfig paths, so the @/ alias is repeated here.
const moduleNameMapper = { "^@/(.*)$": "<rootDir>/src/$1" };

// Server-side tests (*.test.ts) run in Node against a real MongoDB.
const server: Config = {
  displayName: "server",
  testMatch: ["<rootDir>/src/**/*.test.ts"],
  testEnvironment: "node",

  // One in-memory MongoDB for the whole run, started and stopped once.
  globalSetup: "<rootDir>/test/globalSetup.ts",
  globalTeardown: "<rootDir>/test/globalTearDown.ts",

  // Test values for the NextAuth variables, set before each test file loads.
  setupFiles: ["<rootDir>/test/setupEnv.ts"],

  // A fresh database for each test file, dropped when the file finishes.
  setupFilesAfterEnv: ["<rootDir>/test/setupDatabase.ts"],

  moduleNameMapper,
};

// Component tests (*.test.tsx) run in jsdom, a browser simulated in Node.
// They have no database: Mongoose doesn't work in jsdom, and the tests
// replace the server actions a component calls.
const components: Config = {
  displayName: "components",
  testMatch: ["<rootDir>/src/**/*.test.tsx"],
  testEnvironment: "jsdom",
  moduleNameMapper,
};

// Two projects, so each kind of test runs in its own environment. next/jest
// adds what Next.js needs to each one, such as compiling TypeScript and JSX.
export default async function jestConfig(): Promise<Config> {
  return {
    projects: [
      await createJestConfig(server)(),
      await createJestConfig(components)(),
    ],
  };
}
```

**Why**

- **Two kinds of test, two Jest projects.** A file ending in `.test.ts` is a server test: Node, with a database, exactly as before. A file ending in `.test.tsx` is a component test: jsdom, with no database. The ending is the only thing that decides.
- **Component tests have no database.** In jsdom, packages load their browser versions, and Mongoose's browser version can't connect to anything. It isn't needed either: a component reaches the server only through its server actions, and the form's tests replace those with mocks (`jest.mock("./actions")`). That lets a test decide what the server answers, and see whether the form sent anything at all.
- **`next/jest` wraps each project.** `createJestConfig(server)` gives back a function that builds one complete configuration: it compiles TypeScript and JSX, and handles CSS and image imports. Each Jest project needs all of that, so each one is wrapped, and the file exports a function that builds both. Next's compiler also reads each project's `testEnvironment`, so the component tests are compiled for a browser.
- **The global setup only belongs to the server project.** It starts the in-memory MongoDB, which component tests never use.
- **What each package does:**
  - `jest-environment-jsdom` is jsdom for Jest. Its version matches Jest's, 30.5.2.
  - `@testing-library/react` puts a component into jsdom's page.
  - `@testing-library/dom` finds elements the way a user would, by role and label: `getByRole("textbox", { name: "Name" })`. The React package needs it, but doesn't install it, so you install it yourself.
  - `@testing-library/user-event` clicks, types and presses Tab like a person. Each key press fires the same events in the same order as in a real browser: focus, input, blur.
- **Exact versions, each released at least a week ago.** When you give pnpm a version, it saves exactly that version in `package.json`, with no `^`. A brand-new release is the most likely one to be broken, or very occasionally tampered with. A week gives other people time to find out first.

**Check.** Run all the tests:

```bash
pnpm test
```

The summary now ends with `Ran all test suites in 2 projects.` You still see `Test Suites: 3 failed, 20 passed, 23 total`, but now `Tests: 36 failed, 357 passed, 393 total`, because the form's 15 tests run. Run them alone:

```bash
pnpm test EquipmentForm.test.tsx
```

`Tests: 8 failed, 7 passed, 15 total`. They run against LD-06's form:

- The 7 that pass describe what that form already did: it sends the form, shows the server's errors, keeps what was typed, disables the button while saving, and starts the edit form with the item.
- The 8 that fail are the ticket's new work. Seven check fields in the browser, and one removes the server's error once its field changes.

Use the full file name. Jest ignores case when it matches a name, so `pnpm test EquipmentForm` also runs `equipmentForm.test.ts`.

**Commit.**

```bash
git add package.json pnpm-lock.yaml jest.config.ts
git commit -m "test: run component tests in a simulated browser (LD-07)"
```

## Step 2: Reading the list's address

Create `src/lib/equipmentQuery.ts`:

```ts title="src/lib/equipmentQuery.ts"
import { z } from "zod";

// What the equipment list shows, read from its URL, for example
// /groups/…/equipment?q=tent&status=all&page=2. Keeping it in the URL means
// reloading, sharing the link or pressing Back shows the same list.

export const EQUIPMENT_PAGE_SIZE = 20;

export const EQUIPMENT_STATUS_FILTERS = ["active", "retired", "all"] as const;
export type EquipmentStatusFilter = (typeof EQUIPMENT_STATUS_FILTERS)[number];

// Anyone can type anything into a URL, so each value falls back to its
// default instead of failing: .catch() gives the default whenever the rule
// before it says no.
const equipmentQuerySchema = z.object({
  q: z.string().trim().catch(""),
  status: z.enum(EQUIPMENT_STATUS_FILTERS).catch("active"),
  // A whole number from 1 up. Zod's int() also refuses numbers too big to
  // count exactly, so a huge page number becomes 1 too.
  page: z.coerce.number().int().min(1).catch(1),
});

export type EquipmentQuery = z.infer<typeof equipmentQuerySchema>;

export function parseEquipmentQuery(
  searchParams: Record<string, string | string[] | undefined>,
): EquipmentQuery {
  return equipmentQuerySchema.parse(searchParams);
}

// The list's address for a query. Defaults are left out, so the plain list
// is just /groups/…/equipment.
export function equipmentListHref(
  groupId: string,
  { q, status, page }: EquipmentQuery,
): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (status !== "active") params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return `/groups/${groupId}/equipment${search ? `?${search}` : ""}`;
}

// For example "Showing 21–40 of 53". Only for a page that has items.
export function showingText(page: number, total: number): string {
  const first = (page - 1) * EQUIPMENT_PAGE_SIZE + 1;
  const last = Math.min(page * EQUIPMENT_PAGE_SIZE, total);
  return first === last
    ? `Showing ${first} of ${total}`
    : `Showing ${first}–${last} of ${total}`;
}
```

**Why**

- **The address is the list's state.** Reloading, sharing a link and pressing Back all keep the search, the filter and the page, because there's nothing else to keep: the page reads them from the address every time. Nothing is stored in React state.
- **Anything can be typed into an address:** `?page=abc`, `?page=-1`, `?status=deleted`. The schema says what's allowed, and `.catch()` swaps in the default when the value breaks a rule. A broken or old link should still show a list, not an error page. That's the opposite of a form, where you tell the user what's wrong.
- **The page rules:**
  - `z.coerce.number()` turns the text into a number, as `Number()` does: `"2"` gives 2, `"abc"` gives `NaN`.
  - `.int()` refuses `1.5` and `NaN`. In Zod 4, it also refuses numbers too big to store exactly, so `?page=99999999999999999999` gives page 1 too.
  - `.min(1)` refuses `0` and `-1`.
- **A parameter given twice, as in `?q=tent&q=bike`, arrives as a list.** `z.string()` refuses a list, so the search falls back to none.
- **Parameters are only ever text, or lists of text.** That's the type Next.js gives `searchParams`: `Record<string, string | string[] | undefined>`. An address can't hand MongoDB an object such as `{ $ne: "" }`, and the schema checks that the search is a string anyway.
- **The search is trimmed,** so `  tent ` searches for `tent`.
- **`EquipmentQuery` comes from the schema** (`z.infer`), so the type and the rules can't disagree.
- **`equipmentListHref()` builds addresses with `URLSearchParams`.** It encodes the characters that mean something in an address, so a search for `pots & pans #2?` can't break the link. Defaults are left out, so the plain list is `/groups/…/equipment`, and Active, the default filter, never appears in an address.
- **`showingText()` uses an en dash,** "1–20", and says "Showing 21 of 21" when the last page has one item.
- **There's no database in this file,** so its 31 tests take milliseconds. `src/lib/equipment.ts` imports Mongoose, so it's kept separate from this file.

**Check.**

```bash
pnpm test equipmentQuery
```

`Tests: 31 passed, 31 total`.

**Commit.**

```bash
git add src/lib/equipmentQuery.ts
git commit -m "feat(equipment): read the list's search, filter and page from its address (LD-07)"
```

## Step 3: Searching a group's equipment

Replace `src/lib/equipment.ts`. Here's what's new:

- the imports
- everything from `export type EquipmentListItem` to the end of `groupHasEquipment()`

Everything else is as before. `listActiveEquipment()` stays for now, because the list page still uses it. Step 4 deletes it.

```ts title="src/lib/equipment.ts"
import mongoose, { type QueryFilter } from "mongoose";
import { notFound } from "next/navigation";
import { EQUIPMENT_PAGE_SIZE, type EquipmentQuery } from "@/lib/equipmentQuery";
import dbConnect from "@/lib/mongodb";
import {
  Equipment,
  type EquipmentFields,
  type EquipmentStatus,
} from "@/models/Equipment";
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
    // English sorting rules, so "apple" comes before "Banana". Without them
    // MongoDB puts every capital letter before every lowercase one.
    .collation({ locale: "en" })
    .sort({ name: 1 })
    .lean();

  return items.map((item) => ({ id: item._id.toString(), name: item.name }));
}

export type EquipmentListItem = {
  id: string;
  name: string;
  status: EquipmentStatus;
};

export type EquipmentSearchResult = {
  // The items on the page asked for: at most EQUIPMENT_PAGE_SIZE.
  items: EquipmentListItem[];
  // How many items match the search and the filter, on all pages.
  total: number;
};

// Puts a backslash before every character that means something in a
// regular expression, so the search is matched exactly as typed: "(" finds
// names containing "(", and ".*" finds names containing ".*", not every name.
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// One page of the group's items that match the search and the filter,
// sorted by name.
export async function searchEquipment(
  groupId: string,
  { q, status, page }: EquipmentQuery,
): Promise<EquipmentSearchResult> {
  // The group is always in the filter, as in every query on equipment.
  const filter: QueryFilter<EquipmentFields> = { group: groupId };
  if (status !== "all") filter.status = status;
  // Anywhere in the name ("ent" finds "Tent"), ignoring case ("i").
  if (q) filter.name = { $regex: escapeRegExp(q), $options: "i" };

  await dbConnect();
  // The count and the page don't depend on each other, so MongoDB works on
  // both at the same time.
  const [total, items] = await Promise.all([
    Equipment.countDocuments(filter),
    Equipment.find(filter)
      .select("name status")
      // English sorting rules, so "apple" comes before "Banana". Without
      // them MongoDB puts every capital letter before every lowercase one.
      .collation({ locale: "en" })
      // Then by id, so items with the same name always come in the same
      // order. Without it, MongoDB may order them differently for each page,
      // and an item could appear on two pages while another is skipped.
      .sort({ name: 1, _id: 1 })
      // Past the last page, this skips everything and the page is empty.
      .skip((page - 1) * EQUIPMENT_PAGE_SIZE)
      .limit(EQUIPMENT_PAGE_SIZE)
      .lean(),
  ]);

  return {
    items: items.map((item) => ({
      id: item._id.toString(),
      name: item.name,
      status: item.status,
    })),
    total,
  };
}

// Whether the group has any items at all, active or retired. When a search
// finds nothing, this tells "No items yet" apart from "No items match".
export async function groupHasEquipment(groupId: string): Promise<boolean> {
  await dbConnect();
  return (await Equipment.exists({ group: groupId })) !== null;
}

export type EquipmentItem = {
  id: string;
  name: string;
  description: string;
  status: EquipmentStatus;
  // The name of the person who added it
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
  if (!item) {
    return null;
  }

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

- **The group is in the filter from the first line, unconditionally.** The status and the name are added to it, never the other way round. The count uses the same filter, so it can't count another group's items either. `groupHasEquipment()` names the group too. The tests check all three with another group's tent.
- **`QueryFilter<EquipmentFields>` is Mongoose's type for a filter on this model,** so a misspelt field or a status that doesn't exist is a type error.
- **The search is escaped.** `$regex` treats its text as a pattern, not as text:
  - Unescaped, a search for `(` fails with `Regular expression is invalid: missing closing parenthesis`, and the user gets an error page. A search for `.*` matches every name, and so does `$`.
  - Some patterns take a very long time to run against long names. This is called ReDoS, and it's a way to slow a server down on purpose.
  - `escapeRegExp()` puts a backslash before each of the 14 special characters, so each one means itself. The ticket's "matched literally" is exactly this, and the tests try seven of them.
- **`$options: "i"` ignores case.** There's no `^` or `$` around the search, so it matches anywhere in the name.
- **Sorted by name, then by `_id`.** Pages made with `skip` and `limit` only work if the order is the same every time.
  - Two items called Rope are equal as far as the name goes, and MongoDB doesn't promise any order between equal items. It may return them in a different order for each query.
  - Page 1 and page 2 are separate queries, so the same rope could appear on both while another never appears.
  - `_id` is different for every item, so "by name, then by id" puts every item in exactly one place. The test saves 25 tents in reverse id order to catch it.
- **`skip((page - 1) * 20)`:** page 1 skips nothing, and page 3 skips 40. Past the last page, MongoDB simply returns no items, with no special case needed.
- **The count and the page run at the same time** (`Promise.all`). Neither needs the other's answer, so there's no reason to wait for one before starting the other.
- **`total` counts every match, on every page,** so the list can say "of 71" and know how many pages there are.
- **`groupHasEquipment()` uses `exists()`,** which stops at the first item it finds. The list asks it only when a page has no items.
- **`EquipmentListItem` has the status,** so the list can mark retired items when the filter shows all of them. It's a new type rather than a change to `EquipmentSummary`, so `listActiveEquipment()` keeps working until step 4.

**Check.**

```bash
pnpm test src/lib/equipment.test
```

`Tests: 42 passed, 42 total`. Then:

```bash
pnpm typecheck
pnpm lint
```

Both pass. That's the first time `pnpm typecheck` passes since step 0.

**Commit.**

```bash
git add src/lib/equipment.ts
git commit -m "feat(equipment): search, filter and page a group's equipment (LD-07)"
```

## Step 4: The search box and the status filter

Create `src/app/groups/[groupId]/equipment/EquipmentSearch.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/EquipmentSearch.tsx"
import Form from "next/form";
import Link from "next/link";
import {
  EQUIPMENT_STATUS_FILTERS,
  type EquipmentQuery,
  type EquipmentStatusFilter,
  equipmentListHref,
} from "@/lib/equipmentQuery";

const STATUS_LABELS: Record<EquipmentStatusFilter, string> = {
  active: "Active",
  retired: "Retired",
  all: "All",
};

type Props = { groupId: string; query: EquipmentQuery };

// The search box and the status filter. Both change the URL, and the list
// is drawn from the URL.
export function EquipmentSearch({ groupId, query }: Props) {
  return (
    <div className="flex flex-col gap-3">
      {/* Sending the form opens the list with ?q=… in its address. It has no
          page field, so a new search starts on page 1. */}
      <Form
        action={`/groups/${groupId}/equipment`}
        className="flex items-end gap-2"
      >
        <div className="flex grow flex-col gap-1">
          <label htmlFor="q" className="font-medium">
            Search by name
          </label>
          {/* The key gives a new box when the search changes, so after Back
              it shows that page's search, not what was typed last. */}
          <input
            key={query.q}
            id="q"
            name="q"
            type="search"
            defaultValue={query.q}
            className="rounded border border-zinc-400 px-3 py-2"
          />
        </div>
        {/* Searching keeps the filter. */}
        {query.status !== "active" && (
          <input type="hidden" name="status" value={query.status} />
        )}
        <button
          type="submit"
          className="rounded bg-blue-600 px-4 py-2 font-medium text-white"
        >
          Search
        </button>
      </Form>
      <nav aria-label="Status">
        <ul className="flex gap-4">
          {EQUIPMENT_STATUS_FILTERS.map((status) => (
            <li key={status}>
              {/* Changing the filter keeps the search and starts on page 1. */}
              <Link
                href={equipmentListHref(groupId, { ...query, status, page: 1 })}
                aria-current={status === query.status ? "page" : undefined}
                className={
                  status === query.status
                    ? "font-bold"
                    : "text-blue-600 underline"
                }
              >
                {STATUS_LABELS[status]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
```

Replace `src/app/groups/[groupId]/equipment/page.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/page.tsx"
import Link from "next/link";
import { Suspense } from "react";
import {
  canEditEquipment,
  groupHasEquipment,
  searchEquipment,
} from "@/lib/equipment";
import { parseEquipmentQuery } from "@/lib/equipmentQuery";
import { requireMembership } from "@/lib/groups";
import { EquipmentSearch } from "./EquipmentSearch";

export default function EquipmentPage({
  params,
  searchParams,
}: PageProps<"/groups/[groupId]/equipment">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <EquipmentList params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function EquipmentList({
  params,
  searchParams,
}: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);
  const query = parseEquipmentQuery(await searchParams);
  const { items } = await searchEquipment(group.id, query);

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
      <EquipmentSearch groupId={group.id} query={query} />
      {items.length === 0 ? (
        <EmptyList groupId={group.id} />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-2">
              <Link
                href={`/groups/${group.id}/equipment/${item.id}`}
                className="text-blue-600 underline"
              >
                {item.name}
              </Link>
              {item.status === "retired" && (
                <span className="text-sm text-zinc-600">Retired</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

// What the list says when it has no items.
async function EmptyList({ groupId }: { groupId: string }) {
  if (await groupHasEquipment(groupId)) {
    return <p>No items match your search.</p>;
  }
  return <p>No items yet.</p>;
}
```

Nothing uses `listActiveEquipment()` any more. In `src/lib/equipment.ts`, delete it, together with the `EquipmentSummary` type above it. They start at `export type EquipmentSummary` and end with the `}` that closes `listActiveEquipment()`.

**Why**

- **The page is still a server component.** It now reads `searchParams` as well as `params`, both inside `<Suspense>`, for the same reason as since LD-03: reading the request makes the page dynamic, and Cache Components needs that inside `<Suspense>`.
- **The membership check comes first,** then the address is read. Someone who isn't in the group gets the not-found page whatever the address says.
- **`next/form` is a form whose action is an address.**
  - Pressing Search puts the form's fields into the address (`?q=tent`) and opens it, the way a link does, without reloading the page.
  - Before JavaScript has loaded, it works as a plain HTML form.
  - The form has no page field, so a new search starts on page 1, as the ticket asks.
- **The hidden `status` field keeps the filter when searching.** It's left out for Active, so the address stays short.
- **The search box has a `key`.** `defaultValue` only counts when an input first appears.
  - After Back, React keeps the same input, which would still show whatever was typed last.
  - A new key makes a new input with the address's search in it.
  - Next.js's docs say a `key` on `<Form>` itself isn't supported, so it goes on the input.
- **The filter is three links, not a drop-down.**
  - One click changes it, and it works before JavaScript has loaded.
  - Each choice has a real address you can open in a new tab.
  - Each link is built from `{ ...query, status, page: 1 }`, so it keeps the search and starts on page 1, as the ticket asks.
- **`aria-current="page"` marks the chosen filter** for screen readers. The bold text shows it on screen.
- **`Record<EquipmentStatusFilter, string>` makes TypeScript check** that every filter has a label.
- **Two empty states:**
  - `groupHasEquipment()` tells "No items yet", for a group with no items at all, not even retired ones, apart from "No items match your search", for a group whose items the search or the filter rules out.
  - `EmptyList` is an async component, so it only asks MongoDB when the list really is empty.
- **No TanStack Query.** It's for client components that fetch data themselves. Here the browser never fetches the list: each search, filter or page opens an address, and the server draws the list. The ticket asks you to say which you chose, and why, in the PR.
- **The list shows at most 20 items for now:** `searchEquipment()` already returns pages. Step 5 adds the links to the others.

**Check.**

```bash
pnpm typecheck
pnpm lint
```

Both pass. Then, with `pnpm dev` running, open your group's Equipment page. If you followed LD-06's checks, its items are Axe, Big tent and bike, which is retired.

1. Under **Add an item** there's a **Search by name** box, a **Search** button, and the filter: **Active** in bold, **Retired** and **All**.
2. Press **Retired**. The address ends with `?status=retired`, and the list shows only retired items, each marked "Retired". Press **All**: every item, with the retired ones marked. Press **Active**: the address has no `?status` any more.
3. Type `TENT` and press **Search**. The address ends with `?q=TENT`, and only names containing "tent", in any case, are listed: Big tent.
4. With `TENT` still in the box, press **All**. The address ends with `?q=TENT&status=all`: the search is kept.
5. Search for `.*`. You see "No items match your search." There's no error page, and the list doesn't show every item. Search for `(` as well.
6. Press the browser's **Back** button twice. The address goes back to `?q=TENT&status=all`, and the box says `TENT` again.
7. Create a new group, open its Equipment page, and you see "No items yet."

**Commit.**

```bash
git add "src/app/groups/[groupId]/equipment/EquipmentSearch.tsx" "src/app/groups/[groupId]/equipment/page.tsx" src/lib/equipment.ts
git commit -m "feat(equipment): add the search box and the status filter to the list (LD-07)"
```

## Step 5: Pages

Create `src/app/groups/[groupId]/equipment/Pagination.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/Pagination.tsx"
import Link from "next/link";
import {
  EQUIPMENT_PAGE_SIZE,
  type EquipmentQuery,
  equipmentListHref,
} from "@/lib/equipmentQuery";

type Props = { groupId: string; query: EquipmentQuery; total: number };

// Previous and Next, for a list longer than one page. Both keep the search
// and the filter.
export function Pagination({ groupId, query, total }: Props) {
  const pageCount = Math.ceil(total / EQUIPMENT_PAGE_SIZE);
  if (pageCount <= 1) return null;

  return (
    <nav aria-label="Pages" className="flex items-center gap-4">
      {query.page > 1 && (
        <Link
          href={equipmentListHref(groupId, { ...query, page: query.page - 1 })}
          className="text-blue-600 underline"
        >
          Previous
        </Link>
      )}
      <span>
        Page {query.page} of {pageCount}
      </span>
      {query.page < pageCount && (
        <Link
          href={equipmentListHref(groupId, { ...query, page: query.page + 1 })}
          className="text-blue-600 underline"
        >
          Next
        </Link>
      )}
    </nav>
  );
}
```

Replace `src/app/groups/[groupId]/equipment/page.tsx` again. What's new:

- the imports
- `total`
- the "Showing" line and `<Pagination>` around the list
- `EmptyList`, which now handles a page past the end

```tsx title="src/app/groups/[groupId]/equipment/page.tsx"
import Link from "next/link";
import { Suspense } from "react";
import {
  canEditEquipment,
  groupHasEquipment,
  searchEquipment,
} from "@/lib/equipment";
import {
  type EquipmentQuery,
  equipmentListHref,
  parseEquipmentQuery,
  showingText,
} from "@/lib/equipmentQuery";
import { requireMembership } from "@/lib/groups";
import { EquipmentSearch } from "./EquipmentSearch";
import { Pagination } from "./Pagination";

export default function EquipmentPage({
  params,
  searchParams,
}: PageProps<"/groups/[groupId]/equipment">) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-12">
      <Suspense fallback={<p>Loading…</p>}>
        <EquipmentList params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function EquipmentList({
  params,
  searchParams,
}: {
  params: Promise<{ groupId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { groupId } = await params;
  const { group, role } = await requireMembership(groupId);
  const query = parseEquipmentQuery(await searchParams);
  const { items, total } = await searchEquipment(group.id, query);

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
      <EquipmentSearch groupId={group.id} query={query} />
      {items.length === 0 ? (
        <EmptyList groupId={group.id} query={query} total={total} />
      ) : (
        <>
          <p>{showingText(query.page, total)}</p>
          <ul className="flex flex-col gap-2">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-2">
                <Link
                  href={`/groups/${group.id}/equipment/${item.id}`}
                  className="text-blue-600 underline"
                >
                  {item.name}
                </Link>
                {item.status === "retired" && (
                  <span className="text-sm text-zinc-600">Retired</span>
                )}
              </li>
            ))}
          </ul>
          <Pagination groupId={group.id} query={query} total={total} />
        </>
      )}
    </>
  );
}

// What the list says when this page has no items.
async function EmptyList({
  groupId,
  query,
  total,
}: {
  groupId: string;
  query: EquipmentQuery;
  total: number;
}) {
  if (total > 0) {
    // Items match, but not enough to reach this page: an old link, say.
    return (
      <p>
        No items on this page.{" "}
        <Link
          href={equipmentListHref(groupId, { ...query, page: 1 })}
          className="text-blue-600 underline"
        >
          Go to page 1
        </Link>
      </p>
    );
  }
  if (await groupHasEquipment(groupId)) {
    return <p>No items match your search.</p>;
  }
  return <p>No items yet.</p>;
}
```

**Why**

- **`Pagination` draws nothing when everything fits on one page.** The number of pages is the total divided by 20, rounded up: 71 items make 4 pages.
- **Previous and Next are built from `{ ...query, page: … }`,** so they keep the search and the filter. There's no Previous on page 1, and no Next on the last page.
- **"Showing 21–40 of 53"** comes from `showingText()`, and only shows on a page with items.
- **A page past the end has its own empty state.** It happens with an old link after items were retired, or with `?page=99`. `total` is more than 0, but this page has no items, so neither "No items yet" nor "No items match" would be true. The page says "No items on this page." and links to page 1. The ticket asks for an empty state rather than an error. Jumping to the last page instead would show a page that doesn't match the address.
- **Invalid page values never get this far.** `parseEquipmentQuery()` has already turned `0`, `-1` and `abc` into 1.

**Check.**

```bash
pnpm typecheck
pnpm lint
```

Both pass. To see pages, you need more than 20 items. Add some test items in `mongosh`, connected to your development database as in LD-06. Take your group's id from the address of its page:

```js
const group = ObjectId("<your group's id>")
const owner = db.memberships.findOne({ group, role: "owner" }).user
const item = (name) => ({ group, name, description: "", status: "active", createdBy: owner, createdAt: new Date(), updatedAt: new Date() })
db.equipment.insertMany(Array.from({ length: 45 }, (_, i) => item(`Test item ${String(i + 1).padStart(2, "0")}`)))
db.equipment.insertMany(Array.from({ length: 22 }, () => item("Test rope")))
```

That's 67 more active items. Below, *N* is 67 plus your own active items: 69 if you have Axe and Big tent.

1. Open the Equipment page. It says "Showing 1–20 of *N*" and "Page 1 of 4" (or 5, if *N* is over 80), with **Next** but no **Previous**.
2. Press **Next**. The address ends with `?page=2`, and the list says "Showing 21–40 of *N*". **Previous** takes you back.
3. Press **Next** until the last page. It shows what's left, and has no **Next**.
4. Reload: you're still on the same page. Press **Back**: you're on the page before.
5. Search for `test rope`. It says "Showing 1–20 of 22" and "Page 1 of 2". Press **Next**: the address ends with `?q=test+rope&page=2`, and there are the last two ropes.
6. Type `?page=0`, then `?page=abc`, at the end of the list's address. Both show page 1.
7. Type `?page=99`. You see "No items on this page." **Go to page 1** takes you back to the start.

Then delete the test items. The app never deletes equipment, but these were never part of it:

```js
db.equipment.deleteMany({ group, name: /^Test (item|rope)/ })
```

It says `deletedCount: 67`.

**Commit.**

```bash
git add "src/app/groups/[groupId]/equipment/Pagination.tsx" "src/app/groups/[groupId]/equipment/page.tsx"
git commit -m "feat(equipment): split the list into pages of 20 (LD-07)"
```

## Step 6: Checking the form in the browser

Install React Hook Form, and the package that lets it use a Zod schema:

```bash
pnpm add react-hook-form@7.93.0 @hookform/resolvers@7.0.13
```

pnpm notes that a newer `@hookform/resolvers` is available. That's expected: 7.0.13 came out on 9 December, and there have been nine releases since, the latest yesterday. Keep 7.0.13.

`register()`, which connects an input to React Hook Form, returns the props it needs on the input: `name`, `onChange`, `onBlur` and `ref`. `Field` has to pass them on to its `<input>`. Replace `src/components/Field.tsx`:

```tsx title="src/components/Field.tsx"
import type { ComponentProps } from "react";

// Everything an <input> accepts, plus a label and an error message.
type FieldProps = ComponentProps<"input"> & {
  name: string;
  label: string;
  error?: string;
};

// A labelled input with its error message underneath. Any other props, such
// as autoComplete or what React Hook Form's register() returns, go on the
// input.
export default function Field({
  name,
  label,
  type = "text",
  error,
  ...inputProps
}: FieldProps) {
  const errorId = `${name}-error`;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="font-medium">
        {label}
      </label>
      <input
        {...inputProps}
        id={name}
        name={name}
        type={type}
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

Replace `src/app/groups/[groupId]/equipment/EquipmentForm.tsx`:

```tsx title="src/app/groups/[groupId]/equipment/EquipmentForm.tsx"
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { startTransition, useActionState, useMemo } from "react";
import { type FieldErrors, useForm } from "react-hook-form";
import type { z } from "zod";
import Field from "@/components/Field";
import { equipmentFormSchema } from "@/lib/equipmentForm";
import {
  createEquipment,
  editEquipment,
  type EquipmentFormState,
} from "./actions";

type Props = {
  groupId: string;
  // To edit an item, what it says now. Without one, the form adds an item.
  item?: { id: string; name: string; description: string };
};

type EquipmentFormValues = z.input<typeof equipmentFormSchema>;

// The add and edit forms. They check each field in the browser with the
// same rules as the server, and send the form only when every field passes.
// The server still checks it: anyone can send a request without this page.
export function EquipmentForm({ groupId, item }: Props) {
  const [state, formAction, pending] = useActionState(
    item ? editEquipment : createEquipment,
    null,
  );
  const failure = state?.ok === false ? state : null;

  // Made again only when the server sends a new answer. React Hook Form
  // shows these errors each time it gets a new object.
  const serverErrors = useMemo(() => toFormErrors(state), [state]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(equipmentFormSchema),
    // Check a field when the user leaves it, then again as they type.
    mode: "onTouched",
    errors: serverErrors,
  });
  const descriptionError = errors.description?.message;

  return (
    <form
      action={formAction}
      noValidate
      onSubmit={(event) => {
        const form = event.currentTarget;
        // handleSubmit() stops the browser sending the form and checks every
        // field. Only if they all pass does it call the function below.
        handleSubmit(() => {
          startTransition(() => formAction(new FormData(form)));
        })(event);
      }}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="groupId" value={groupId} />
      {item && <input type="hidden" name="itemId" value={item.id} />}
      <Field
        label="Name"
        defaultValue={item?.name}
        error={errors.name?.message}
        {...register("name")}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor="description" className="font-medium">
          Description (optional)
        </label>
        <textarea
          id="description"
          rows={4}
          defaultValue={item?.description}
          {...register("description")}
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

// The server's field errors in React Hook Form's shape: the first message
// for each field.
function toFormErrors(
  state: EquipmentFormState,
): FieldErrors<EquipmentFormValues> | undefined {
  if (state?.ok !== false || !state.fieldErrors) return undefined;
  const errors: FieldErrors<EquipmentFormValues> = {};
  for (const field of ["name", "description"] as const) {
    const message = state.fieldErrors[field]?.[0];
    if (message) errors[field] = { type: "server", message };
  }
  return errors;
}
```

**Why: `Field`**

- **It accepts everything an `<input>` accepts** (`ComponentProps<"input">`), and passes on whatever it doesn't use itself.
- **`{...inputProps}` comes first,** so nothing passed in can overwrite the `id`, `name`, `type` or `aria-` attributes after it.
- **In React 19, `ref` is an ordinary prop,** so it reaches the `<input>` like any other. Older tutorials wrap the component in `forwardRef` for this.
- **The sign-in, sign-up, group and invite forms pass the same props as before,** so they behave exactly as they did.

**Why: the form**

- **The rules are LD-06's schema.** `zodResolver(equipmentFormSchema)` lets React Hook Form check the fields with it, so the browser and the server use the same rules and the same messages, written once. That's why LD-06 put the schema in a file that imports only Zod.
- **`mode: "onTouched"`:**
  - An error appears when the user leaves a field, or presses the button.
  - It never appears while they type into a field for the first time.
  - Once they've left a field, it's checked again as they type, so the error goes as soon as they fix it.
- **`handleSubmit()` checks every field before sending anything.**
  - It calls `event.preventDefault()`, so neither the browser nor React sends the form.
  - It checks all the fields, and moves focus to the first one that's wrong.
  - Only if they all pass does it call the function you give it.
- **That function sends the form's `FormData` to the action inside `startTransition()`.** An action from `useActionState()` has to be called in a transition. That's what makes `pending` true while it runs, and so it disables the button and shows "Saving…".
- **`event.currentTarget` is read before `handleSubmit()`.** React only sets it while the event is being handled. By the time the fields have been checked, it's `null`.
- **The form keeps `action={formAction}`.** Before JavaScript has loaded, the browser can still send the form straight to the server action, and the server checks it.
- **The server still checks everything.** Anyone can send a request without this page: an old tab, or a script. LD-06's tests of the actions still prove the server refuses bad input.
- **The server's field errors show against their fields:**
  - `toFormErrors()` turns them into React Hook Form's shape.
  - The `errors` option shows them like the browser's own, and moves focus to the field.
  - React Hook Form replaces its errors each time it gets a new object. `useMemo` makes a new one only when a new answer arrives. Without it, every keystroke would bring the server's error back.
- **What the user typed stays after the server says no.** The form is no longer sent the browser's way, so React doesn't reset it, and LD-06's `values` aren't needed to fill it again.
- **The inputs keep `defaultValue`.** React Hook Form reads its starting value from the input. The page's HTML already has the item's name in the edit form, before any JavaScript has run.
- **A form the browser stops never reaches the server, so it writes no audit event.** The audit log records what reached the server. A request that skips the page is still checked by the server, and recorded.

**Check.**

```bash
pnpm test EquipmentForm.test.tsx
```

`Tests: 15 passed, 15 total`. Then everything:

```bash
pnpm test
pnpm typecheck
pnpm lint
```

`Test Suites: 23 passed, 23 total` and `Tests: 424 passed, 424 total`, and the other two pass. Then, with `pnpm dev` running:

1. Open **Add an item**. Click **Name**, then press Tab. "Name is required." appears straight away. Type a name: it goes as you type.
2. Clear the name and paste 81 characters into it. There's no error while the cursor is in the field. Press Tab: "Name can be at most 80 characters."
3. With that error showing, press **Add item**. Nothing is sent, and the cursor moves to **Name**. In the browser's developer tools, the Network tab shows no new request.
4. Type `Canoe` as the name and press **Add item**. The button says "Saving…" and is greyed out for a moment, then the canoe's page opens.
5. Press **Edit**. The form shows the canoe. Clear the name and press **Save changes**: "Name is required." Type `Red canoe` and save: the page shows the new name.
6. Look at the newest audit events in `mongosh`:

   ```js
   db.auditevents.find({ action: /^equipment\./ }, { action: 1, outcome: 1, reason: 1 }).sort({ at: -1 }).limit(2)
   ```

   Newest first: `equipment.edit` with `success`, and `equipment.create` with `success`. The invalid attempts never reached the server, so nothing was recorded for them.
7. Sign out and sign in again. The sign-in form uses `Field` too, and still works.

**Commit.** Two commits, because the change to `Field` affects every form:

```bash
git add src/components/Field.tsx
git commit -m "refactor(forms): let Field pass other props to its input (LD-07)"

git add package.json pnpm-lock.yaml "src/app/groups/[groupId]/equipment/EquipmentForm.tsx"
git commit -m "feat(equipment): check the form in the browser before sending it (LD-07)"
```

## Step 7: Final checks and the pull request

Run all four checks. They must all pass:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

The build still lists the four equipment pages as `◐`.

Then go through the **Definition of done** in the [epic](../tickets/LD-00-epic.md). In particular:

- No `console.log`, commented-out code or stray TODOs.
- `git status` shows nothing left over.

Push the branch and open the PR against `develop`:

```bash
gh auth status    # the active account must be your personal one, not your work one
git push -u origin LD-07-equipment-dashboard
gh pr create --base develop --title "LD-07: Equipment dashboard"
```

Fill in the PR template from the epic. These are the decisions in this ticket that a reviewer will want to see under **Decisions and open questions**:

- **No TanStack Query.** The ticket asks which you chose and why. The list is a server component drawn from the address. The browser never fetches the list itself: searching, filtering and changing page each open an address.
- **The address is read with a Zod schema whose `.catch()` falls back to the defaults,** so `?page=abc`, `?page=-1` or `?status=deleted` show a list, never an error.
- **The search is escaped,** so it's matched exactly as typed. It matches anywhere in the name and ignores case.
- **The list is sorted by name, then by `_id`,** so items with the same name keep their order across pages. None is repeated, and none is skipped.
- **The search uses `next/form`, and the filter is three links.** Both work before JavaScript has loaded, and both start again from page 1.
- **There are three empty states.** "No items yet" means the group has no items at all. "No items match your search" means the search or the filter ruled them out. "No items on this page." is for a page past the end, with a link to page 1.
- **The form uses React Hook Form with LD-06's schema,** and checks a field when the user leaves it (`mode: "onTouched"`). The server still checks everything, and its field errors show against their fields through React Hook Form's `errors` option.
- **A form the browser stops writes no audit event,** because it never reaches the server. Requests that skip the page are still checked and recorded.
- **`Field` passes any other props on to its input,** so `register()` can reach it. The other forms behave as before.
- **Component tests run in a second Jest project, in jsdom, with no database.** The new packages are pinned to exact versions that are at least a week old.
- **Open question: the search can't use an index.** A "contains" search reads every item in the group, and the sort happens in memory. That's fine for a club's equipment. A group with thousands of items would want an index on `{ group, status, name }`. Should it be added now?
- **Still open from LD-06:** the last edit wins.
- **Still open from LD-04:** a form sent after the session has ended is stopped by the proxy, with no message and no audit event.

In **AI use**, say three things:

- you followed this guide, which Claude wrote
- Claude wrote the tests
- both are logged in `docs/ai-log.md`

Then tell me the PR is ready, and I'll review it.

## When something goes wrong

| What you see | Why | Fix |
|---|---|---|
| `Cannot find module '@testing-library/react'` in step 0 | The testing packages aren't installed yet. | Expected. Step 1 installs them. |
| Every form test fails with `TypeError: Cannot read properties of undefined (reading 'Symbol(Node prepared with document state workarounds)')` | The form's tests ran in Node instead of jsdom. | Check that `jest.config.ts` has both projects, and that the test file ends in `.test.tsx`. |
| `pnpm test EquipmentForm` runs two files and 32 tests | Jest ignores case when it matches file names, so `equipmentForm.test.ts` matches too. | Use `pnpm test EquipmentForm.test.tsx`. |
| `pnpm typecheck` fails in steps 1 and 2 | The tests import `searchEquipment()` and `equipmentQuery.ts`, which don't exist yet. | Expected until step 3. |
| Searching for `(` shows an error page, and the terminal says `MongoServerError: Regular expression is invalid: missing closing parenthesis` | The search went to MongoDB as a pattern. | Use `escapeRegExp(q)` in the filter, not `q`. |
| After **Back**, the search box shows the search you typed last, not the one in the address | The input has no `key`, so React keeps the old one. | Add `key={query.q}` to the input, not to `<Form>`. |
| Choosing a filter loses the search, or stays on page 3 | The filter's link isn't built from the whole query. | Use `equipmentListHref(groupId, { ...query, status, page: 1 })`. |
| The test "orders items with the same name by id…" fails | The sort has no `_id`. | `.sort({ name: 1, _id: 1 })`. |
| Name always shows "Invalid input: expected string, received undefined" | `Field` doesn't pass `register()`'s props on, so React Hook Form never sees the input. | Put `{...inputProps}` on the `<input>` in `Field`. |
| The button never says "Saving…", and the console says `An async function with useActionState was called outside of a transition` | The action was called directly. | Wrap the call: `startTransition(() => formAction(new FormData(form)))`. |
| pnpm says `Ignored build scripts`, or that a newer version is available | pnpm's usual notices. | Nothing to do. Keep the versions in this guide. |

## If you look at other tutorials

- **Many keep the search in `useState` and fetch the list with `useEffect` or TanStack Query.** That's for a list the browser fetches itself. Here the address holds the state and the server draws the list, so reloading, sharing and Back work without extra code.
- **Older Next.js tutorials read `searchParams` as a plain object.** Since Next.js 15 it's a promise you `await`, like `params`.
- **React 18 tutorials use `forwardRef`** to pass a `ref` through a component like `Field`. In React 19, `ref` is an ordinary prop.
- **Older form tutorials use `useFormState` from `react-dom`.** React 19 renamed it to `useActionState`, and moved it to `react`.
- **Some React Hook Form tutorials call the server action directly with `await` inside `handleSubmit`.** The action then runs outside `useActionState`, so there's no `pending`, and the form doesn't work before JavaScript has loaded. Here it goes through `useActionState`, inside `startTransition()`.
- **Zod 3 tutorials** let `.int()` accept numbers too big to store exactly. Zod 4 refuses them, which this guide relies on for huge page numbers.
- **Next.js's own Jest guide sets `testEnvironment: "jsdom"` for the whole project.** That would break the server tests, which need Node and a database, so this project has two Jest projects.
- **Many testing tutorials use `@testing-library/jest-dom`** for matchers such as `toBeInTheDocument()`. These tests use Jest's own matchers instead, so there's one package fewer.
