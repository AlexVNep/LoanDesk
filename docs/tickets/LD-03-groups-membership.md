# LD-03 · Groups and membership (first vertical slice)

**Type:** Story · **Estimate:** 1 day (day 2) · **Depends on:** LD-02 · **Epic:** [LD-00](LD-00-epic.md) · **Guide:** [step by step](../guides/LD-03-groups-membership.md)

## Story

As a signed-in user, I want to create a group and see the groups I belong to, so that I have somewhere to lend and book equipment.

## Scope

- `Group` model: name, timestamps.
- `Membership` model: user, group, role (`owner`, `member` or `viewer`), timestamps.
- A create-group form and server action. The creator becomes the group's owner.
- A "My groups" page listing every group the user belongs to, with their role in each.
- A group home page at `/groups/[groupId]` showing the group's name and the user's role. Later tickets put their pages under this route.

This is the first vertical slice: form → server action → validation → database → page. Keep it small and get the pattern right, because every later ticket copies it.

## Acceptance criteria

- Group name is required, 1–60 characters after trimming, and validated on the server.
- Creating a group creates the group and an `owner` membership for the creator.
- A user can't have two memberships in the same group. The database enforces this, not just the code.
- "My groups" lists only groups the user is a member of, with the right role for each.
- The group home page shows the group's name and the current user's role.
- Opening `/groups/[groupId]` for a group you don't belong to shows the same not-found page as a group that doesn't exist.

## Tests (minimum)

- Creating a group makes the group and an owner membership.
- Invalid names are rejected on the server.
- A signed-out call to the create action is rejected and creates nothing.
- A second membership for the same user and group is rejected.
- "My groups" doesn't include groups the user isn't in.
- The group page is not-found for a non-member and for a made-up id.

## Out of scope

Renaming or deleting groups, leaving a group, changing roles, removing members, invites (LD-05).

## Notes

- This action isn't audited yet. LD-04 adds the shared wrapper and audit trail, and moves this action onto it.
