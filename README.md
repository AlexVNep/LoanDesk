# Loan Desk

A small multi-tenant app where groups lend and book shared equipment, with role-based access and an audit trail. It's a two-week practice project: the plan and tickets are in [docs/tickets](docs/tickets/LD-00-epic.md).

## Requirements

- **Node.js 26.** The version is in `.nvmrc`, so with nvm, `nvm use` picks it up.
- **pnpm 10.33.2**, as pinned in `package.json`.
- **A MongoDB server** to run the app. The tests don't need one: they start their own in-memory MongoDB.

## Setup

```bash
nvm use
pnpm install
cp .env.example .env.local   # then set the values for your machine
pnpm dev                     # http://localhost:3000
```

`pnpm install` may report that it skipped the install scripts of `mongodb-memory-server` and `@parcel/watcher`. That's expected. The MongoDB binary the tests use is downloaded on the first `pnpm test` instead, which takes a while once (a few hundred MB) and is cached after that.

## Environment variables

| Variable          | Required | What it is                                                                          |
| ----------------- | -------- | ----------------------------------------------------------------------------------- |
| `MONGODB_URI`     | Yes      | MongoDB connection string, starting with `mongodb://` or `mongodb+srv://`           |
| `NEXTAUTH_SECRET` | Yes      | Signs the session cookies. At least 32 random characters: `openssl rand -base64 32` |
| `NEXTAUTH_URL`    | Yes      | The app's address, such as `http://localhost:3000`                                  |

The app checks these when the server starts (`src/instrumentation.ts`). If one is missing or invalid, the server stops with an error naming it.

## Scripts

| Script           | What it does                                        |
| ---------------- | --------------------------------------------------- |
| `pnpm dev`       | Runs the development server with hot reload         |
| `pnpm build`     | Builds for production                               |
| `pnpm start`     | Serves the production build                         |
| `pnpm lint`      | Runs ESLint                                         |
| `pnpm lint:fix`  | Runs ESLint and fixes what it can                   |
| `pnpm typecheck` | Checks types with TypeScript, without writing files |
| `pnpm test`      | Runs the Jest tests against an in-memory MongoDB    |

## Tests

`pnpm test` starts one in-memory MongoDB for the whole run and gives each test file its own empty database, which is dropped when the file finishes. The setup is in `test/`. Test files sit next to the code they test, as `*.test.ts`.

Jest runs with Node's `--experimental-vm-modules` flag, because the MongoDB driver loads a Node module in a way Jest only allows with it. Each run therefore prints an `ExperimentalWarning`, which is harmless.
