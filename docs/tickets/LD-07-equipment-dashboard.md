# LD-07 · Equipment dashboard: search, filter, pagination, inline validation

**Type:** Story · **Estimate:** 1 day (day 6) · **Depends on:** LD-06 · **Epic:** [LD-00](LD-00-epic.md) · **Guide:** [step by step](../guides/LD-07-equipment-dashboard.md)

## Story

As a group member, I want to search and filter the group's equipment, so that I can find an item quickly in a long list.

## Scope

- Add a search box, a status filter and pagination to the LD-06 list.
- Add inline client-side validation to the create and edit form with React Hook Form, reusing the LD-06 schema.

## Acceptance criteria

**List**

- Search matches item names anywhere in the name, ignoring case.
- Search text is matched literally. Searching for `(`, `.*` or `\` finds names containing those characters and doesn't cause an error.
- The status filter has three options: Active (the default), Retired and All.
- The list shows 20 items per page, sorted by name.
- No item appears on two pages or is skipped, even when several items share a name.
- Search, filter and page are kept in the URL, so reloading, sharing a link or pressing Back keeps them.
- Changing the search or the filter goes back to page 1.
- Invalid page values (`0`, `-1`, `abc`) are treated as page 1. A page past the end shows the empty state, not an error.
- The list shows where you are, for example "Showing 21–40 of 53".
- "No items yet" and "No items match your search" are separate empty states.

**Form**

- Field errors appear when the user leaves a field or submits, before anything is sent to the server.
- The server still validates. An error the server returns shows against the right field.
- The submit button is disabled while saving.

## Tests (minimum)

- Search: ignores case, handles special characters, shows the no-match state.
- Filter: each of the three options.
- Pagination: first and last page boundaries, an out-of-range page, invalid page values, and items with the same name split across a page boundary.
- Form: a client-side error shows before submit, and a server-side error shows against its field.

## Out of scope

Choosing a sort order, saved filters, infinite scroll, bulk actions.

## Notes

- TanStack Query is in the stack. Use it if you fetch the list from the client. If the list is a server component driven by URL parameters, you may not need it. Either is fine; say which you chose and why in the PR.
