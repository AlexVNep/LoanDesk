# LD-11 · Main journey test, README, decision note, clean-up

**Type:** Task · **Estimate:** 1 day (day 10) · **Depends on:** all other tickets · **Epic:** [LD-00](LD-00-epic.md)

## Summary

Prove the features work together across the whole journey, document the project so someone else can run it, write up one trade-off, and leave the codebase clean.

This ticket can be two or three PRs (journey test, docs, clean-up). Keep them separate.

## Scope

**1. Main journey test (Jest)**

One Jest test file that walks through the journey by calling the server actions and queries in order, against the real test database, the way the pages would. There's no browser in this project (see the epic's changes from the original plan), so this is the test that proves the tickets fit together.

1. An owner signs up, creates a group and adds an item.
2. The owner invites a second person as a member.
3. The second person signs up and accepts the invite with its token, and joins the group.
4. The member books the item.
5. The owner tries to book overlapping dates and is rejected.
6. The owner reads the audit log and sees the booking and the rejected attempt.

**2. One failure path, in the same file**

- The member from step 3 asks for the audit log and is denied. This checks that accepting the invite gave them the member role and not owner.

**3. README**

What the app is, setup, environment variables, scripts, how to run the tests, a few lines on the project structure, and known limitations (including that there are no browser tests).

**4. Decision note**

`docs/decisions/0001-<topic>.md`, at most one page, on one trade-off. Overlap prevention from LD-08 is the suggested topic. Cover the context, the options you considered, what you chose, and what it costs.

**5. Clean-up**

Look through the codebase for leftover `console.log` calls, commented-out code, unused exports and TODOs. Remove each one or turn it into a ticket.

**6. AI log**

Make sure `docs/ai-log.md` is complete.

## Acceptance criteria

- The journey test passes as part of `pnpm test`, starting from an empty database like every other test file.
- The journey test calls the same server actions the pages use. It doesn't insert documents directly to set things up.
- Someone new can clone the repo, follow the README, and get the app and the tests running without asking you anything.
- The decision note covers context, options, decision and consequences.
- The clean-up PR only removes and tidies. It doesn't change behaviour. A bug found during clean-up gets its own ticket and PR.

## Out of scope

New features. Anything left over from earlier tickets goes into its own ticket, not into this one.
