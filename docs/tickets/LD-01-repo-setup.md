# LD-01 · Repo setup and test harness

**Type:** Task · **Estimate:** 1 day (day 1) · **Depends on:** none · **Epic:** [LD-00](LD-00-epic.md)

## Summary

Create the app and the tooling every later ticket relies on, so that from LD-02 onward writing the test first is cheap.

## Scope

- A Next.js 16 App Router app with TypeScript in strict mode, Tailwind 4 and ESLint.
- A MongoDB connection through Mongoose that's reused across hot reloads and server action calls, not opened per request.
- Environment variables validated at startup.
- Jest configured for TypeScript and running against a real, throwaway MongoDB (for example `mongodb-memory-server`). Each test file starts from an empty database.
- Playwright installed, with one smoke test that loads the home page.
- `.env.example` listing every variable the app needs, with placeholder values. Real `.env` files are git-ignored.
- Pinned tool versions:
  - Node.js 26, pinned in `.nvmrc` and in `package.json` as `"engines": { "node": ">=26" }`, so every terminal uses the same Node and the same global tools.
  - pnpm 10.33.2, the same version as the main Merlynn repo (`aiea`), pinned in `package.json` as `"packageManager": "pnpm@10.33.2"`. Commit `pnpm-lock.yaml`; there's no `package-lock.json`.
- Scripts in `package.json`: `dev`, `build`, `lint`, `typecheck`, `test`, `test:e2e`.
- `docs/ai-log.md` with an empty table: date, tool, what you asked, what you did with it.
- A short `README.md` covering install and the scripts. LD-11 finishes it.
- `docs/tickets/` committed in the first commit.

## Acceptance criteria

- On a fresh clone, `pnpm install`, copying `.env.example` to `.env.local` and `pnpm dev` serves the home page.
- `pnpm test` runs a sample test that writes a document to MongoDB and reads it back. It passes without a MongoDB server installed or running on the machine.
- Tests don't share data: a document written in one test file isn't visible in another.
- `pnpm test:e2e` passes.
- `pnpm lint` and `pnpm typecheck` pass with no warnings.
- Starting the app with a required variable missing (for example the MongoDB URI) fails straight away with an error naming that variable, not a vague connection error later.

## Tests

- The sample database round-trip.
- Env validation: missing variable fails with a message naming it; valid env passes.
- The Playwright smoke test.

## Out of scope

Models other than whatever the sample test needs, auth, any UI beyond a placeholder home page, CI.

## Notes

- Don't create models for later tickets now. Each model arrives with the ticket that first needs it, so a test drives its shape.
- Since version 10, pnpm doesn't run dependencies' install scripts until you approve them (`pnpm approve-builds`). If a package with a native build, such as bcrypt or argon2 in LD-02, fails at runtime, check this first.
