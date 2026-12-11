# LD-10 · Audit log viewer

**Type:** Story · **Estimate:** 1 day (day 9) · **Depends on:** LD-04 · **Epic:** [LD-00](LD-00-epic.md)

## Story

As a group owner, I want to see what has happened in my group, including attempts that failed or were denied, so that I can spot mistakes and misuse.

## Acceptance criteria

- Only owners can open the audit log. Members and viewers are denied, and each denied attempt is itself logged.
- The log shows the group's events, newest first: time, actor's name, action, target, outcome and reason.
- Signed-out attempts show the actor as "Signed-out user".
- Filters: outcome, action, actor, and a date range. Filters can be combined.
- The date range includes the whole of the "to" day.
- The log shows 25 events per page, with the same URL and page-number rules as the LD-07 list.
- The log is read-only. There's no way to edit or delete events from the UI or through any action.

## Tests (minimum)

- A member and a viewer can't open the log, and their attempts are logged.
- Each filter on its own, and two combined.
- An event late on the "to" day is included.
- Pagination: page boundaries and an out-of-range page.

## Out of scope

Export, retention or clean-up of old events, a log across groups, live updates.

## Notes

- Add an index that supports the default query (one group, newest first), and check that the query uses it.
