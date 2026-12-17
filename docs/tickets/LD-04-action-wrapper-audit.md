# LD-04 · Shared server-action wrapper with role checks and audit events

**Type:** Task · **Estimate:** 1 day (day 3) · **Depends on:** LD-03 · **Epic:** [LD-00](LD-00-epic.md) · **Guide:** [step by step](../guides/LD-04-action-wrapper-audit.md)

## Summary

Every server action that touches group data goes through one wrapper. It checks the session, checks the user's membership and role in the target group, validates input, runs the action, and writes one audit event for whatever happened. Get this right once, and LD-05 to LD-10 don't each reinvent it.

## Scope

- A wrapper for server actions that:
  - requires a signed-in user;
  - knows which group the action targets and which roles may run it;
  - validates input against a Zod schema on the server;
  - runs the action only if every check passes;
  - returns one consistent result shape the UI can rely on: success with data, or failure with a code and a message safe to show the user;
  - writes exactly one audit event per call, whatever the outcome.
- An `AuditEvent` model (fields below).
- A helper for server components that read group data, using the same membership check as the wrapper, so pages and actions can't disagree about who's a member.
- Move LD-03's create-group action onto the wrapper. It has no group until it runs, so decide how the wrapper handles that and explain your choice in the PR.

## Audit event

Each event records:

| Field | Meaning |
|---|---|
| `at` | When it happened |
| `actor` | The user who made the request (empty for a signed-out request) |
| `group` | The group the request targeted |
| `action` | A stable name, for example `equipment.retire` |
| `target` | The type and id of the thing acted on, when there is one |
| `outcome` | `success`, `denied`, `rejected` or `error` (see below) |
| `reason` | A short code for any outcome other than success, for example `NOT_MEMBER` or `INVITE_EXPIRED` |

Outcomes:

- `denied`: not signed in, not a member, or role not allowed.
- `rejected`: invalid input, or a business rule said no (such as an overlapping booking).
- `error`: anything unexpected.

Audit events never contain passwords, password hashes or invite tokens. They're append-only: nothing in the app updates or deletes them.

## Acceptance criteria

- A signed-out call is denied, and the action doesn't run.
- A call from someone who isn't a member of the target group is denied, and the action doesn't run.
- A call from a member whose role isn't allowed is denied, and the action doesn't run.
- Invalid input is rejected with field-level errors, and the action doesn't run.
- If the action throws, the caller gets a generic error. No stack trace, database message or internal detail reaches the client.
- Each of the outcomes above, and a successful call, writes exactly one audit event with the right outcome and reason.
- You've decided what happens when writing the audit event itself fails, and explained the choice in the PR.

## Tests (minimum)

Test the wrapper on its own with a small test-only action, separate from any feature:

- One test per outcome: signed out, non-member, role not allowed, invalid input, action throws, success. Each test checks both the returned result and the audit event that was written.
- On every failure path, the action body never runs.

## Out of scope

The audit log UI (LD-10). Rate limiting. Auditing sign-in and sign-up.

## Notes

- Some rules depend on the record as well as the role, such as "the creator or an owner can cancel a booking". The wrapper checks the role; the action checks the rest. Both have to pass.
