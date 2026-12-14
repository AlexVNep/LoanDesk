import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

// Runs before each test file. Gives the file its own empty database, so data
// written in one test file is never visible in another.

const baseUri = process.env.MONGODB_TEST_BASE_URI;

if (!baseUri) {
  throw new Error(
    "MONGODB_TEST_BASE_URI is not set. Run the tests with `pnpm test`.",
  );
}

// Set here rather than in beforeAll, so it's in place before the test file's
// imports run. It also overrides any MONGODB_URI loaded from a .env file, so
// tests can never reach a real database.
process.env.MONGODB_URI = `${baseUri}/test_${randomUUID().replaceAll("-", "")}`;

afterAll(async () => {
  if (mongoose.connection.readyState === mongoose.ConnectionStates.connected) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
});
