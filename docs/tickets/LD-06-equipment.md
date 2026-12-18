# LD-06 · Equipment: create, edit, retire

**Type:** Story · **Estimate:** 1 day (day 5) · **Depends on:** LD-04 · **Epic:** [LD-00](LD-00-epic.md) · **Guide:** [step by step](../guides/LD-06-equipment.md)

## Story

As a group member, I want to add, update and retire the group's equipment, so that everyone can see what's available to book.

## Scope

- `Equipment` model: group, name, description (optional), status (`active` or `retired`), creator, timestamps.
- A basic list page under the group showing its active items. LD-07 adds search, filtering and pagination.
- An item detail page.
- Create and edit forms and a retire action. All three are server actions that go through the LD-04 wrapper.

## Acceptance criteria

- Owners and members can create, edit and retire items. Viewers can see items but can't change them.
- Name is required, 1–80 characters after trimming. Description is optional, at most 500 characters. Both are validated on the server, and errors show against their field.
- Editing changes the name and description only. It can't change the item's group, status or creator.
- Retiring sets the status to `retired`. Retiring an item that's already retired is rejected.
- Retired items can't be edited.
- Opening an item that doesn't exist shows the not-found page.
- Every create, edit and retire writes an audit event, whether it succeeds or not.

## Tests (minimum)

- Create, edit and retire each succeed for a member.
- Each validation rule rejects bad input on the server.
- A viewer can't create, edit or retire.
- An edit that tries to change the group, status or creator doesn't change them.
- Retiring twice is rejected, and so is editing a retired item.

## Out of scope

Hard delete, un-retiring, images or uploads, categories, quantities.

## Notes

- Define the validation schema once, so LD-07 can reuse it on the client and the rules can't drift apart.
