import type { MongoMemoryServer } from "mongodb-memory-server";

declare global {
  // Set in test/globalSetup.ts and stopped in test/globalTearDown.ts.
  var __MONGOD__: MongoMemoryServer | undefined;
}
