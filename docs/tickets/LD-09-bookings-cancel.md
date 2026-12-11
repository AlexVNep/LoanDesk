# LD-09 · Bookings: cancel

**Type:** Story · **Estimate:** 0.5 day (day 8) · **Depends on:** LD-08 · **Epic:** [LD-00](LD-00-epic.md)

## Story

As the person who made a booking, or as a group owner, I want to cancel a booking, so that the item is free for someone else.

## Acceptance criteria

- The person who made a booking can cancel it. An owner can cancel any booking in the group. Other members and viewers can't cancel it.
- Cancelling sets the status to `cancelled` and records who cancelled it and when. The booking isn't deleted.
- Cancelling a booking that's already cancelled is rejected.
- A booking whose end date has passed can't be cancelled.
- Once a booking is cancelled, its dates can be booked again.
- The cancel button shows only for people who can cancel that booking.
- Every cancel attempt writes an audit event, whether it succeeds or not.

## Tests (minimum)

- The booker cancels their own booking.
- An owner cancels someone else's booking.
- Another member can't cancel it, and nor can a viewer.
- Cancelling twice is rejected, and so is cancelling a booking that has ended.
- After a cancellation, the same dates can be booked again.

## Out of scope

Partial cancellation, cancellation reasons, notifying the booker.
