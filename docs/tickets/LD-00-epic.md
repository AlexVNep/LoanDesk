# LD-00 · Epic: Loan Desk

**Type:** Epic · **Duration:** 10 working days · **Reviewer:** Claude (acting as senior developer)

## Goal

Build Loan Desk, a small multi-tenant app where groups lend and book shared equipment, with role-based access and an audit trail.

The app is the vehicle, not the point. The point is to practise the habits the last PR review found weakest: authorization enforced on the server, queries scoped to the group, behavioural tests that cover failure paths, and keeping each change small and on-scope. Getting those right matters more than finishing every feature.

## Stack

Next.js 16 (App Router, server actions), React 19, TypeScript, Tailwind 4, MongoDB with Mongoose 9, NextAuth 4 (credentials provider), Zod 4, React Hook Form, TanStack Query, Jest. Node.js 26, and pnpm 10.33.2 (the same pnpm as the main Merlynn repo).

## In scope

- **Accounts and groups:** sign up and sign in. A user belongs to one or more groups as an owner, member or viewer.
- **Invites:** an owner invites by email. Invites expire after 7 days, can be revoked, and can be used once.
- **Equipment:** members create, edit and retire items in their group.
- **Bookings:** members book an item for a date range. Overlapping bookings are rejected. The creator or an owner can cancel.
- **Audit log:** every state change writes an event with actor, target and outcome, including failed and denied attempts. Owners can view it, filtered and paginated.
- **Dashboard:** equipment list with search, status filter and pagination, plus a form with inline validation.

## Out of scope

Email sending, file uploads, real-time updates, SSO, billing.

Also out, unless a ticket says otherwise: password reset, changing a member's role, removing members, leaving a group, ownership transfer, editing a booking, hard-deleting equipment.

If you think something out of scope is needed, write it up as a new ticket (LD-12 onward) and check with me before building it. Don't fold it into the ticket you're on.

## Access rules

These apply to every ticket.

**Tenancy.** Everything that belongs to a group (its equipment, bookings, invites, memberships and audit events) is visible only to that group's members. To anyone else it behaves as if it doesn't exist: a not-found response, not "forbidden".

**Roles.**

| Action | Owner | Member | Viewer |
|---|:-:|:-:|:-:|
| See the group, its equipment and bookings | ✓ | ✓ | ✓ |
| Create, edit and retire equipment | ✓ | ✓ | |
| Book equipment | ✓ | ✓ | |
| Cancel their own booking | ✓ | ✓ | |
| Cancel anyone's booking in the group | ✓ | | |
| Create and revoke invites, see pending invites | ✓ | | |
| View the audit log | ✓ | | |

## Tickets

| Key | Ticket | Day(s) | Depends on |
|---|---|---|---|
| [LD-01](LD-01-repo-setup.md) | Repo setup and test harness | 1 | none |
| [LD-02](LD-02-auth.md) | Sign up, sign in, sign out | 1–2 | LD-01 |
| [LD-03](LD-03-groups-membership.md) | Groups and membership (first vertical slice) | 2 | LD-02 |
| [LD-04](LD-04-action-wrapper-audit.md) | Shared server-action wrapper with role checks and audit events | 3 | LD-03 |
| [LD-05](LD-05-invites.md) | Invites | 3–4 | LD-04 |
| [LD-06](LD-06-equipment.md) | Equipment: create, edit, retire | 5 | LD-04 |
| [LD-07](LD-07-equipment-dashboard.md) | Equipment dashboard: search, filter, pagination, inline validation | 6 | LD-06 |
| [LD-08](LD-08-bookings-create.md) | Bookings: create with overlap prevention | 7–8 | LD-06 |
| [LD-09](LD-09-bookings-cancel.md) | Bookings: cancel | 8 | LD-08 |
| [LD-10](LD-10-audit-log-viewer.md) | Audit log viewer | 9 | LD-04 |
| [LD-11](LD-11-e2e-docs-cleanup.md) | Main journey test, README, decision note, clean-up | 10 | all |

Three changes from the original plan:

1. Audit events are written from LD-04 onward instead of being added on day 9. Adding them on day 9 would mean one PR touching every action. Day 9 is now only the viewer.
2. The dashboard, which had no day, sits with equipment on day 6.
3. No Playwright (decided 11 December 2026). The brief lists it in the stack and asks for a Playwright flow on day 10. Instead, LD-11 tests the main journey with Jest by calling the server actions in order. That still proves the features work together on the server, but no test opens the pages in a browser, so a broken form or link would only show up by hand.

## Workflow

1. One branch per ticket, named after it and cut from `develop`: `LD-05-invites`.
2. Write the failing test first, then the code that makes it pass. Commit in that order so the history shows it.
3. Small conventional commits that name the ticket: `feat(invites): reject expired invites (LD-05)`.
4. One PR per ticket, targeting `develop`, using the template below. Tell me when it's ready and I'll review it.
5. Answer review comments with new commits rather than rewriting history, so I can see what changed.
6. Merge into `develop` after approval. If you're waiting on review, you can branch the next ticket off the current one, but keep the PRs separate.

`main` holds the last known-good state. Merge `develop` into `main` at milestones you choose, at the latest when LD-11 is done.

### PR template

```markdown
## What
<!-- The change, in a few lines. -->

## Why
<!-- The ticket, and anything the reader needs to know about the approach. -->

## Tests
<!-- What you added, including failure paths, and how to run them. -->

## Decisions and open questions
<!-- Anything you decided without asking, or weren't sure about. -->

## AI use
<!-- "None", or what you used it for. Also logged in docs/ai-log.md. -->
```

## Definition of done

Every ticket, before it's ready for review:

- Every acceptance criterion has a test that would fail without the change.
- Every server action has at least one failure-path test.
- Tests run against a real MongoDB instance. Models and queries aren't mocked.
- Input is validated on the server. Client-side validation is extra, never the only check.
- `lint`, `typecheck` and `test` all pass.
- No `console.log`, commented-out code or stray TODOs.
- Nothing outside the ticket's scope. An unrelated fix gets its own small PR.
- The PR description is filled in, including the AI-use section.

## AI use

From LD-02 on, this is a guided project, as your supervisor decided on 14 December 2026. For each ticket I write a step-by-step guide in `docs/guides/`. It gives the code to write, explains why it's written that way, and ends every step with a check and a commit. I've checked each guide's code against the tests, lint, the type check and a production build, and in the browser, before you get it.

I also write the tests, as agreed with your senior developer on 14 December 2026.

You work through the guide yourself: type the code, run the checks, make the commits and open the PR. I review the PR against the ticket as before. Be ready to explain any line of it in your own words. If a step in a guide doesn't work, tell me rather than working around it, so the guide gets fixed.

I write each guide when you start its ticket, so that it builds on the code you actually have.

Keep a short log in `docs/ai-log.md`: date, tool, what you asked, and what you did with the answer. I add the rows for the guides and tests I write.

## Review

I review each PR against its ticket's acceptance criteria, the definition of done, the access rules above, and the hidden traps from the brief. Each comment is marked **blocking** or **nit**. Blocking comments are resolved before merge.
