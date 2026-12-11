# LD-11 · End-to-end test, README, decision note, clean-up

**Type:** Task · **Estimate:** 1 day (day 10) · **Depends on:** all other tickets · **Epic:** [LD-00](LD-00-epic.md)

## Summary

Prove the main journey works end to end, document the project so someone else can run it, write up one trade-off, and leave the codebase clean.

This ticket can be two or three PRs (end-to-end tests, docs, clean-up). Keep them separate.

## Scope

**1. Playwright: main journey**

1. An owner signs up, creates a group and adds an item.
2. The owner invites a second person as a member and copies the link.
3. The second person signs up through the link and joins the group.
4. The member books the item.
5. The owner tries to book overlapping dates and is rejected.
6. The owner opens the audit log and sees the booking and the rejected attempt.

**2. Playwright: one failure path**

- A member who goes straight to the audit log URL is denied.

**3. README**

What the app is, setup, environment variables, scripts, how to run each test suite, a few lines on the project structure, and known limitations.

**4. Decision note**

`docs/decisions/0001-<topic>.md`, at most one page, on one trade-off. Overlap prevention from LD-08 is the suggested topic. Cover the context, the options you considered, what you chose, and what it costs.

**5. Clean-up**

Look through the codebase for leftover `console.log` calls, commented-out code, unused exports and TODOs. Remove each one or turn it into a ticket.

**6. AI log**

Make sure `docs/ai-log.md` is complete.

## Acceptance criteria

- The end-to-end tests pass from an empty database, and pass again when run a second time straight after.
- Someone new can clone the repo, follow the README, and get the app and every test suite running without asking you anything.
- The decision note covers context, options, decision and consequences.
- The clean-up PR only removes and tidies. It doesn't change behaviour. A bug found during clean-up gets its own ticket and PR.

## Out of scope

New features. Anything left over from earlier tickets goes into its own ticket, not into this one.
