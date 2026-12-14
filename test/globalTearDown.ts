// Runs once after all test files.
export default async function globalTeardown() {
  await globalThis.__MONGOD__?.stop();
}
