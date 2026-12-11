# LD-08 · Bookings: create with overlap prevention

**Type:** Story · **Estimate:** 1.5 days (days 7–8) · **Depends on:** LD-06 · **Epic:** [LD-00](LD-00-epic.md)

## Story

As a group member, I want to book an item for a range of dates, so that it's mine for those days and nobody else can book it.

## Scope

- `Booking` model: group, item, who booked it, start date, end date, status (`active` or `cancelled`), timestamps.
- A booking form on the item page.
- The item page lists the item's upcoming active bookings: who, from and to.

## Date rules

- A booking covers whole calendar days. The start and end dates are both included, so a one-day booking has the same start and end.
- Two bookings overlap if they share at least one day.
- The end date must be on or after the start date.
- The start date can't be in the past. Today is allowed.
- A booking can be at most 30 days long.

Examples, for an existing booking on the same item:

| Existing booking | New booking | Result |
|---|---|---|
| 10th–12th | 12th–14th | Rejected: both include the 12th |
| 10th–12th | 13th–15th | Accepted: adjacent, no shared day |
| 10th–12th | 8th–10th | Rejected: both include the 10th |
| 10th–12th | 11th–11th | Rejected: inside the existing booking |
| 10th–12th | 9th–13th | Rejected: covers the existing booking |
| 10th–12th, cancelled | 10th–12th | Accepted: cancelled bookings don't count |
| 10th–12th on a different item | 10th–12th | Accepted: different item |

## Acceptance criteria

- Owners and members can book. Viewers can't.
- Retired items can't be booked. Retiring an item leaves its existing bookings as they are.
- Overlap is checked per item, against active bookings only.
- When several requests for overlapping dates on the same item arrive at the same moment, exactly one succeeds. The others are rejected as overlaps.
- A rejected booking tells the user it overlaps an existing booking.
- Every booking attempt writes an audit event, whether it succeeds or not.

## Tests (minimum)

- Every row of the examples table.
- Date validation: end before start, start in the past, longer than 30 days.
- A viewer can't book, and a retired item can't be booked.
- Concurrency: send several overlapping booking requests at once against the real test database and check that exactly one booking exists. Run it several times to make sure it isn't passing by luck.

## Out of scope

Editing a booking, recurring bookings, time-of-day bookings, approvals, waitlists.

## Notes

- Decide how you store dates so a booking doesn't shift by a day for someone in another timezone. Explain your choice in the PR.
- How you prevent overlaps under concurrency is the suggested topic for the LD-11 decision note. Note the options you look at while you work on this ticket.
