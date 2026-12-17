# LD-05 · Invites

**Type:** Story · **Estimate:** 1.5 days (days 3–4) · **Depends on:** LD-04 · **Epic:** [LD-00](LD-00-epic.md) · **Guide:** [step by step](../guides/LD-05-invites.md)

## Story

As a group owner, I want to invite people by email with a role I choose, so that they can join my group.

## Scope

- `Invite` model.
- Owners can create an invite (email and role), see pending invites, and revoke one.
- An invitee opens the invite link, signs in or signs up, and accepts.
- No email is sent. After creating an invite, the owner sees the invite link and passes it on however they like.

## Acceptance criteria

**Creating**

- Only owners can create invites. The role is `member` or `viewer`.
- The email is validated and normalised the same way as at sign-up.
- Inviting someone who's already a member is rejected.
- Inviting an email that already has a pending invite to this group is rejected. The owner can revoke the old one and send a new one.
- The invite link contains a token that can't be guessed or worked out from anything else, including the invite's database id.
- The invite expires 7 days after it's created.

**Pending list**

- Owners see the group's pending invites: email, role, who sent it, and when it expires.
- Used, revoked and expired invites aren't shown as pending.

**Revoking**

- Only owners can revoke, and only a pending invite. Revoking a used, expired or already revoked invite is rejected.

**Accepting**

- A signed-out visitor to the invite link is asked to sign in or sign up, then brought back to the invite. The return link only ever leads to a page inside the app.
- The signed-in user's email must match the invited email. If it doesn't, acceptance is rejected and the invite still works for the right person.
- Accepting a valid invite creates a membership with the invited role and marks the invite used.
- An expired, revoked or used invite can't be accepted, and the page says which of those it is.
- An unknown token shows a general "this invite isn't valid" message.
- Accepting the same invite twice, including two requests at the same moment, results in one membership.

**Audit**

- Creating, revoking and accepting all write audit events, including denied and rejected attempts.

## Tests (minimum)

- Each rejection above has its own test.
- Expiry is tested just before and just after the 7-day mark.
- Two simultaneous accepts of one invite create one membership.
- A wrong-email accept is rejected, and the right user can still accept afterwards.
- Members and viewers can't create or revoke invites.

## Out of scope

Sending email, resending or extending an invite, inviting someone as an owner, bulk invites, links that work for any email.

## Notes

- Accepting is the one action where the user isn't a member yet. It still needs a signed-in user and still writes audit events. Decide how it fits the LD-04 wrapper and say so in the PR.
- Expiry tests shouldn't depend on the real clock. Make the current time something a test can control.
