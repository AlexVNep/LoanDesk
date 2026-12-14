import { MongoMemoryServer } from "mongodb-memory-server";

// Runs once before all test files: one in-memory MongoDB for the whole run.
// Each test file gets its own database on it (see test/setupDatabase.ts).
export default async function globalSetup() {
  const mongod = await MongoMemoryServer.create();
  globalThis.__MONGOD__ = mongod;
  process.env.MONGODB_TEST_BASE_URI = mongod.getUri().replace(/\/$/, "");
}
