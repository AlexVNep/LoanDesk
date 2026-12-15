# LD-02 · Sign up, sign in, sign out

**Type:** Story · **Estimate:** 1 day (days 1–2) · **Depends on:** LD-01 · **Epic:** [LD-00](LD-00-epic.md) · **Guide:** [step by step](../guides/LD-02-auth.md)

## Story

As a new user, I want to create an account and sign in, so that I can join groups and book equipment.

## Scope

- `User` model: name, email, password hash, timestamps.
- Sign-up page and server action.
- Sign in and sign out through NextAuth 4's credentials provider.
- Every page except sign-up and sign-in needs a session. Signed-out visitors are sent to sign-in.
- After signing in or up, the user lands on their groups page (an empty placeholder until LD-03).

## Acceptance criteria

**Sign up**

- Name (1–80 characters after trimming), email, and password (at least 8 characters) are required and validated on the server. Errors show next to the field they belong to.
- Email is trimmed and lowercased before it's stored or compared, so `Sam@Example.com` and `sam@example.com` are the same account.
- Signing up with an email that's already registered fails, and no second user is created. That holds even when two sign-up requests for the same email arrive at the same moment.
- Passwords are stored only as a hash from a slow password-hashing algorithm (bcrypt or argon2), never in plain text.
- A successful sign-up leaves the user signed in.

**Sign in and out**

- The right email and password sign the user in.
- A wrong password and an unknown email show the same message, so the form doesn't reveal which emails have accounts.
- Signing out ends the session; protected pages redirect to sign-in afterwards.

**Session**

- The session holds the user's id, name and email. Server code gets the current user from the session, never from anything the client sends.

## Tests (minimum)

- Sign-up creates exactly one user, and the stored password isn't the plain text.
- A duplicate email is rejected, including one that differs only in case.
- Two simultaneous sign-ups with the same email produce one user.
- Each validation rule rejects bad input on the server.
- Credential checking fails for a wrong password and for an unknown email.
- A signed-out request to a protected page is redirected to sign-in.

## Out of scope

Password reset, email verification, rate limiting, OAuth or SSO, account deletion, profile editing. Audit events: auth isn't tied to a group, and the audit log starts in LD-04.

## Notes

- NextAuth 4's credentials provider only works with the JWT session strategy.
- Next.js 16 changed some conventions that older NextAuth tutorials rely on (for example, middleware). Check the current Next.js docs before copying a pattern from a tutorial.
